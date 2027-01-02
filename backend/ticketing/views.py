from datetime import timedelta
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import (
    Count,
    Exists,
    OuterRef,
    Prefetch,
    Subquery,
    Sum,
    Value,
)
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response

from .models import Event, InventoryHold, Order, Seat, TicketType
from .serializers import (
    AdminEventCreateSerializer,
    CheckoutSerializer,
    EventSerializer,
    EventUpdateSerializer,
    HoldRequestSerializer,
    TicketCheckInSerializer,
)
from .throttles import BuyThrottle


HOLD_DURATION = timedelta(minutes=10)


def events_with_inventory():
    now = timezone.now()
    active_hold_quantities = (
        InventoryHold.objects.filter(
            ticket_type_id=OuterRef("pk"),
            status=InventoryHold.Status.ACTIVE,
            expires_at__gt=now,
        )
        .order_by()
        .values("ticket_type_id")
        .annotate(total=Sum("quantity"))
        .values("total")[:1]
    )
    ticket_types = TicketType.objects.annotate(
        sold_count=Count("orders", distinct=True)
    ).annotate(
        held_count=Coalesce(
            Subquery(active_hold_quantities),
            Value(0),
        )
    ).order_by("price", "id")
    return Event.objects.prefetch_related(
        Prefetch("ticket_types", queryset=ticket_types),
    )


@api_view(["GET"])
@permission_classes([AllowAny])
def event_list(request):
    events = events_with_inventory().filter(status=Event.Status.PUBLISHED).order_by("starts_at")
    return Response(EventSerializer(events, many=True).data)


@api_view(["GET"])
@permission_classes([AllowAny])
def event_detail(request, event_id):
    event = get_object_or_404(
        events_with_inventory(),
        id=event_id,
        status=Event.Status.PUBLISHED,
    )
    return Response(EventSerializer(event).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def current_user(request):
    return Response(
        {
            "id": request.user.id,
            "username": request.user.get_username(),
            "is_staff": request.user.is_staff,
            "is_superuser": request.user.is_superuser,
        }
    )


@api_view(["GET", "POST"])
@permission_classes([IsAdminUser])
def admin_event_list(request):
    if request.method == "GET":
        events = events_with_inventory().order_by("-starts_at")
        return Response(EventSerializer(events, many=True).data)

    serializer = AdminEventCreateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    event = serializer.save()
    return Response(
        EventSerializer(events_with_inventory().get(id=event.id)).data,
        status=status.HTTP_201_CREATED,
    )


@api_view(["GET", "PATCH", "PUT"])
@permission_classes([IsAdminUser])
def admin_event_detail(request, event_id):
    event = get_object_or_404(Event, id=event_id)
    if request.method == "GET":
        return Response(
            EventSerializer(events_with_inventory().get(id=event.id)).data
        )

    serializer = EventUpdateSerializer(
        event,
        data=request.data,
        partial=request.method == "PATCH",
    )
    serializer.is_valid(raise_exception=True)
    updated_event = serializer.save()
    return Response(
        EventSerializer(events_with_inventory().get(id=updated_event.id)).data
    )


@api_view(["GET"])
@permission_classes([IsAdminUser])
def admin_order_list(request):
    orders = Order.objects.select_related(
        "user",
        "seat",
        "seat__event",
        "ticket_type",
        "ticket_type__event",
    ).order_by("-created_at")
    results = []
    for order in orders:
        event = order.seat.event if order.seat_id else order.ticket_type.event
        result = {
            "id": order.id,
            "username": order.user.get_username(),
            "email": order.user.email,
            "event_id": event.id,
            "event_title": event.title,
            "category": event.category,
            "venue": event.venue,
            "starts_at": event.starts_at,
            "price": order.price,
            "created_at": order.created_at,
        }
        if order.seat_id:
            result.update(
                {
                    "ticket_kind": "reserved",
                    "level": order.seat.level,
                    "section": order.seat.section,
                    "row": order.seat.row,
                    "number": order.seat.number,
                    "ticket_name": None,
                }
            )
        else:
            result.update(
                {
                    "ticket_kind": "general",
                    "level": None,
                    "section": None,
                    "row": None,
                    "number": None,
                    "ticket_name": order.ticket_type.name,
                }
            )
        results.append(result)
    return Response(results)


@api_view(["POST"])
@permission_classes([IsAdminUser])
def admin_check_in(request):
    serializer = TicketCheckInSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    ticket_code = serializer.validated_data["ticket_code"]
    event_id = serializer.validated_data["event_id"]

    with transaction.atomic():
        order = (
            Order.objects.select_for_update()
            .filter(ticket_code=ticket_code)
            .first()
        )
        if order is None or (
            order.seat.event_id if order.seat_id else order.ticket_type.event_id
        ) != event_id:
            return Response(
                {"error": "Ticket not found for this event."},
                status=status.HTTP_404_NOT_FOUND,
            )
        if order.checked_in_at is not None:
            return Response(
                {
                    "error": "This ticket has already been checked in.",
                    "checked_in_at": order.checked_in_at,
                    "ticket": order_data(order),
                },
                status=status.HTTP_409_CONFLICT,
            )

        order.checked_in_at = timezone.now()
        order.save(update_fields=["checked_in_at"])

    return Response(
        {
            "status": "checked_in",
            "attendee": order.user.get_username(),
            "ticket": order_data(order),
        },
        status=status.HTTP_200_OK,
    )


@api_view(["GET"])
@permission_classes([AllowAny])
def seat_list(request, event_id):
    get_object_or_404(
        Event,
        id=event_id,
        status=Event.Status.PUBLISHED,
        seating_mode=Event.SeatingMode.RESERVED,
    )
    seats = (
        Seat.objects.filter(event_id=event_id)
        .annotate(
            is_held=Exists(
                InventoryHold.objects.filter(
                    seat_id=OuterRef("pk"),
                    status=InventoryHold.Status.ACTIVE,
                    expires_at__gt=timezone.now(),
                )
            )
        )
        .order_by("level", "section", "row", "number")
        .values("id", "level", "section", "row", "number", "price", "is_sold", "is_held")
    )
    return Response(list(seats))


def active_holds_for_user(user):
    now = timezone.now()
    InventoryHold.objects.filter(
        user=user,
        status=InventoryHold.Status.ACTIVE,
        expires_at__lte=now,
    ).update(status=InventoryHold.Status.EXPIRED)
    return (
        InventoryHold.objects.filter(
            user=user,
            status=InventoryHold.Status.ACTIVE,
            expires_at__gt=now,
        )
        .select_related("seat", "seat__event", "ticket_type", "ticket_type__event")
        .order_by("created_at")
    )


def hold_data(hold):
    if hold.seat_id:
        event = hold.seat.event
        item = {
            "ticket_kind": "reserved",
            "level": hold.seat.level,
            "section": hold.seat.section,
            "row": hold.seat.row,
            "number": hold.seat.number,
            "ticket_name": None,
            "quantity": 1,
        }
    else:
        event = hold.ticket_type.event
        item = {
            "ticket_kind": "general",
            "level": None,
            "section": None,
            "row": None,
            "number": None,
            "ticket_name": hold.ticket_type.name,
            "quantity": hold.quantity,
        }
    return {
        "id": hold.id,
        "seat_id": hold.seat_id,
        "ticket_type_id": hold.ticket_type_id,
        "event_id": event.id,
        "event_title": event.title,
        "venue": event.venue,
        "starts_at": event.starts_at,
        "price": hold.price,
        "subtotal": hold.price * hold.quantity,
        "quantity": item.pop("quantity"),
        "expires_at": hold.expires_at,
        **item,
    }


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def cart(request):
    items = [hold_data(hold) for hold in active_holds_for_user(request.user)]
    total = sum((item["subtotal"] for item in items), Decimal("0.00"))
    return Response({"items": items, "total": total})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([BuyThrottle])
def hold_seat(request, seat_id):
    seat = get_object_or_404(Seat, id=seat_id)
    now = timezone.now()
    with transaction.atomic():
        seat = Seat.objects.select_for_update().select_related("event").get(id=seat.id)
        if (
            seat.event.status != Event.Status.PUBLISHED
            or seat.event.seating_mode != Event.SeatingMode.RESERVED
        ):
            return Response({"error": "This seat is not available."}, status=404)
        if seat.is_sold:
            return Response({"error": "Seat already sold."}, status=status.HTTP_409_CONFLICT)

        InventoryHold.objects.filter(
            seat=seat,
            status=InventoryHold.Status.ACTIVE,
            expires_at__lte=now,
        ).update(status=InventoryHold.Status.EXPIRED)
        existing_hold = InventoryHold.objects.filter(
            seat=seat,
            status=InventoryHold.Status.ACTIVE,
            expires_at__gt=now,
        ).first()
        if existing_hold and existing_hold.user_id != request.user.id:
            return Response({"error": "Seat is temporarily held."}, status=status.HTTP_409_CONFLICT)

        expires_at = now + HOLD_DURATION
        if existing_hold:
            existing_hold.expires_at = expires_at
            existing_hold.save(update_fields=["expires_at"])
            hold = existing_hold
        else:
            hold = InventoryHold.objects.create(
                user=request.user,
                seat=seat,
                quantity=1,
                price=seat.price,
                expires_at=expires_at,
            )
    return Response(hold_data(hold), status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([BuyThrottle])
def hold_ticket_type(request, ticket_type_id):
    serializer = HoldRequestSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    quantity = serializer.validated_data["quantity"]
    ticket_type = get_object_or_404(TicketType, id=ticket_type_id)
    now = timezone.now()

    with transaction.atomic():
        ticket_type = (
            TicketType.objects.select_for_update()
            .select_related("event")
            .get(id=ticket_type.id)
        )
        if (
            ticket_type.event.status != Event.Status.PUBLISHED
            or ticket_type.event.seating_mode != Event.SeatingMode.GENERAL
        ):
            return Response({"error": "This ticket type is not available."}, status=404)

        InventoryHold.objects.filter(
            ticket_type=ticket_type,
            status=InventoryHold.Status.ACTIVE,
            expires_at__lte=now,
        ).update(status=InventoryHold.Status.EXPIRED)
        existing_hold = InventoryHold.objects.filter(
            user=request.user,
            ticket_type=ticket_type,
            status=InventoryHold.Status.ACTIVE,
            expires_at__gt=now,
        ).first()
        other_holds = InventoryHold.objects.filter(
            ticket_type=ticket_type,
            status=InventoryHold.Status.ACTIVE,
            expires_at__gt=now,
        )
        if existing_hold:
            other_holds = other_holds.exclude(id=existing_hold.id)
        held_quantity = other_holds.aggregate(total=Sum("quantity"))["total"] or 0
        sold_count = Order.objects.filter(ticket_type=ticket_type).count()
        if sold_count + held_quantity + quantity > ticket_type.capacity:
            available = max(ticket_type.capacity - sold_count - held_quantity, 0)
            return Response(
                {
                    "error": "Not enough tickets are available.",
                    "available": available,
                },
                status=status.HTTP_409_CONFLICT,
            )

        expires_at = now + HOLD_DURATION
        if existing_hold:
            existing_hold.quantity = quantity
            existing_hold.expires_at = expires_at
            existing_hold.save(update_fields=["quantity", "expires_at"])
            hold = existing_hold
        else:
            hold = InventoryHold.objects.create(
                user=request.user,
                ticket_type=ticket_type,
                quantity=quantity,
                price=ticket_type.price,
                expires_at=expires_at,
            )
    return Response(hold_data(hold), status=status.HTTP_201_CREATED)


@api_view(["DELETE"])
@permission_classes([IsAuthenticated])
def release_hold(request, hold_id):
    with transaction.atomic():
        hold = get_object_or_404(
            InventoryHold.objects.select_for_update(),
            id=hold_id,
            user=request.user,
            status=InventoryHold.Status.ACTIVE,
        )
        hold.status = InventoryHold.Status.RELEASED
        hold.save(update_fields=["status"])
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([BuyThrottle])
def checkout(request):
    serializer = CheckoutSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    hold_ids = serializer.validated_data["hold_ids"]

    with transaction.atomic():
        selected_holds = list(
            InventoryHold.objects.filter(user=request.user, id__in=hold_ids)
            .order_by("id")
        )
        if len(selected_holds) != len(hold_ids):
            return Response(
                {"error": "One or more reservations were not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        seat_ids = [hold.seat_id for hold in selected_holds if hold.seat_id]
        ticket_type_ids = [
            hold.ticket_type_id for hold in selected_holds if hold.ticket_type_id
        ]
        locked_seats = {
            seat.id: seat
            for seat in Seat.objects.select_for_update()
            .filter(id__in=seat_ids)
            .order_by("id")
        }
        locked_ticket_types = {
            ticket_type.id: ticket_type
            for ticket_type in TicketType.objects.select_for_update()
            .filter(id__in=ticket_type_ids)
            .order_by("id")
        }
        holds = list(
            InventoryHold.objects.select_for_update()
            .filter(user=request.user, id__in=hold_ids)
            .order_by("id")
        )
        if len(holds) != len(hold_ids):
            return Response(
                {"error": "One or more reservations were not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        now = timezone.now()
        expired_ids = [
            hold.id
            for hold in holds
            if hold.status == InventoryHold.Status.ACTIVE and hold.expires_at <= now
        ]
        if expired_ids:
            InventoryHold.objects.filter(id__in=expired_ids).update(
                status=InventoryHold.Status.EXPIRED
            )
            for hold in holds:
                if hold.id in expired_ids:
                    hold.status = InventoryHold.Status.EXPIRED

        if all(hold.status == InventoryHold.Status.CONFIRMED for hold in holds):
            existing_orders = list(
                Order.objects.filter(
                    user=request.user,
                    inventory_hold_id__in=hold_ids,
                )
                .select_related("seat", "seat__event", "ticket_type", "ticket_type__event")
                .order_by("id")
            )
            order_counts = {}
            for order in existing_orders:
                order_counts[order.inventory_hold_id] = (
                    order_counts.get(order.inventory_hold_id, 0) + 1
                )
            if any(
                order_counts.get(hold.id, 0) != hold.quantity
                for hold in holds
            ):
                return Response(
                    {"error": "The previous checkout could not be verified."},
                    status=status.HTTP_409_CONFLICT,
                )
            total = sum((order.price for order in existing_orders), Decimal("0.00"))
            return Response(
                {
                    "orders": [order_data(order) for order in existing_orders],
                    "total": total,
                },
                status=status.HTTP_200_OK,
            )

        if any(hold.status != InventoryHold.Status.ACTIVE for hold in holds):
            return Response(
                {"error": "One or more reservations are no longer active. Refresh your cart."},
                status=status.HTTP_409_CONFLICT,
            )

        if any(
            (hold.seat_id and hold.seat_id not in locked_seats)
            or (hold.ticket_type_id and hold.ticket_type_id not in locked_ticket_types)
            for hold in holds
        ):
            return Response(
                {"error": "One or more reserved items are no longer available."},
                status=status.HTTP_409_CONFLICT,
            )

        event_ids = {
            locked_seats[hold.seat_id].event_id
            if hold.seat_id in locked_seats
            else locked_ticket_types[hold.ticket_type_id].event_id
            for hold in holds
        }
        events = {
            event.id: event
            for event in Event.objects.filter(id__in=event_ids)
        }
        if len(events) != len(event_ids):
            return Response(
                {"error": "One or more events are no longer available."},
                status=status.HTTP_409_CONFLICT,
            )
        for hold in holds:
            if hold.seat_id:
                seat = locked_seats.get(hold.seat_id)
                if (
                    seat is None
                    or seat.is_sold
                    or seat.orders.exists()
                    or events[seat.event_id].status != Event.Status.PUBLISHED
                    or events[seat.event_id].seating_mode != Event.SeatingMode.RESERVED
                ):
                    return Response(
                        {"error": "A reserved seat is no longer available."},
                        status=status.HTTP_409_CONFLICT,
                    )
            else:
                ticket_type = locked_ticket_types.get(hold.ticket_type_id)
                if (
                    ticket_type is None
                    or events[ticket_type.event_id].status != Event.Status.PUBLISHED
                    or events[ticket_type.event_id].seating_mode != Event.SeatingMode.GENERAL
                ):
                    return Response(
                        {"error": "A ticket type is no longer available."},
                        status=status.HTTP_409_CONFLICT,
                    )

        active_quantities = {
            item["ticket_type_id"]: item["quantity"]
            for item in InventoryHold.objects.filter(
                ticket_type_id__in=ticket_type_ids,
                status=InventoryHold.Status.ACTIVE,
                expires_at__gt=now,
            )
            .values("ticket_type_id")
            .annotate(quantity=Sum("quantity"))
        }
        for ticket_type_id, ticket_type in locked_ticket_types.items():
            sold_count = Order.objects.filter(ticket_type_id=ticket_type_id).count()
            if sold_count + active_quantities.get(ticket_type_id, 0) > ticket_type.capacity:
                return Response(
                    {"error": "A ticket type no longer has enough capacity."},
                    status=status.HTTP_409_CONFLICT,
                )

        created_order_ids = []
        for hold in holds:
            if hold.seat_id:
                seat = locked_seats[hold.seat_id]
                order = Order.objects.create(
                    user=request.user,
                    inventory_hold=hold,
                    seat=seat,
                    price=hold.price,
                )
                seat.is_sold = True
                seat.save(update_fields=["is_sold"])
                created_order_ids.append(order.id)
            else:
                for _ in range(hold.quantity):
                    order = Order.objects.create(
                        user=request.user,
                        inventory_hold=hold,
                        ticket_type_id=hold.ticket_type_id,
                        price=hold.price,
                    )
                    created_order_ids.append(order.id)

        InventoryHold.objects.filter(id__in=hold_ids).update(
            status=InventoryHold.Status.CONFIRMED
        )
        orders = list(
            Order.objects.filter(id__in=created_order_ids)
            .select_related("seat", "seat__event", "ticket_type", "ticket_type__event")
            .order_by("id")
        )
        total = sum((order.price for order in orders), Decimal("0.00"))

    return Response(
        {
            "orders": [order_data(order) for order in orders],
            "total": total,
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([BuyThrottle])
def buy(request, seat_id):
    seat = get_object_or_404(
        Seat.objects.select_related("event"),
        id=seat_id,
        event__status=Event.Status.PUBLISHED,
        event__seating_mode=Event.SeatingMode.RESERVED,
    )
    with transaction.atomic():
        seat = Seat.objects.select_for_update().get(id=seat.id)
        if seat.is_sold or InventoryHold.objects.filter(
            seat=seat,
            status=InventoryHold.Status.ACTIVE,
            expires_at__gt=timezone.now(),
        ).exists():
            return Response({"error": "Seat taken or temporarily held"}, status=status.HTTP_409_CONFLICT)
        try:
            with transaction.atomic():
                Order.objects.create(user=request.user, seat=seat, price=seat.price)
        except IntegrityError:
            return Response({"error": "Seat taken"}, status=status.HTTP_409_CONFLICT)
        seat.is_sold = True
        seat.save(update_fields=["is_sold"])

    return Response({"status": "bought", "seat": seat.id}, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([BuyThrottle])
def buy_ticket_type(request, ticket_type_id):
    ticket_type = get_object_or_404(
        TicketType,
        id=ticket_type_id,
        event__status=Event.Status.PUBLISHED,
        event__seating_mode=Event.SeatingMode.GENERAL,
    )
    with transaction.atomic():
        ticket_type = TicketType.objects.select_for_update().get(id=ticket_type.id)
        sold_count = Order.objects.filter(ticket_type=ticket_type).count()
        held_count = (
            InventoryHold.objects.filter(
                ticket_type=ticket_type,
                status=InventoryHold.Status.ACTIVE,
                expires_at__gt=timezone.now(),
            ).aggregate(total=Sum("quantity"))["total"]
            or 0
        )
        if sold_count + held_count >= ticket_type.capacity:
            return Response(
                {"error": "This ticket type is sold out."},
                status=status.HTTP_409_CONFLICT,
            )
        order = Order.objects.create(
            user=request.user,
            ticket_type=ticket_type,
            price=ticket_type.price,
        )
    return Response(
        {
            "status": "bought",
            "order_id": order.id,
            "ticket_type_id": ticket_type.id,
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def my_orders(request):
    orders = Order.objects.filter(user=request.user).select_related(
        "seat",
        "seat__event",
        "ticket_type",
        "ticket_type__event",
    ).order_by("-created_at")
    return Response([order_data(order) for order in orders])


def order_data(order):
    event = order.seat.event if order.seat_id else order.ticket_type.event
    result = {
        "id": order.id,
        "ticket_code": str(order.ticket_code),
        "event_id": event.id,
        "event_title": event.title,
        "category": event.category,
        "venue": event.venue,
        "starts_at": event.starts_at,
        "price": order.price,
        "created_at": order.created_at,
        "checked_in_at": order.checked_in_at,
    }
    if order.seat_id:
        result.update(
            {
                "ticket_kind": "reserved",
                "ticket_name": None,
                "level": order.seat.level,
                "section": order.seat.section,
                "row": order.seat.row,
                "number": order.seat.number,
            }
        )
    else:
        result.update(
            {
                "ticket_kind": "general",
                "ticket_name": order.ticket_type.name,
                "level": None,
                "section": None,
                "row": None,
                "number": None,
            }
        )
    return result
