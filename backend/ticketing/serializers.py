import json
from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from .models import Event, InventoryHold, Seat, TicketType


MAX_EVENT_IMAGE_BYTES = 5 * 1024 * 1024


def validate_event_image(image):
    if image and image.size > MAX_EVENT_IMAGE_BYTES:
        raise serializers.ValidationError("Event images must be 5 MB or smaller.")
    return image


class TicketTypeSerializer(serializers.ModelSerializer):
    sold_count = serializers.IntegerField(read_only=True, default=0)
    held_count = serializers.IntegerField(read_only=True, default=0)
    available = serializers.SerializerMethodField()

    class Meta:
        model = TicketType
        fields = (
            "id",
            "name",
            "price",
            "capacity",
            "sold_count",
            "held_count",
            "available",
        )

    def get_available(self, ticket_type):
        sold_count = getattr(ticket_type, "sold_count", None)
        if sold_count is None:
            sold_count = ticket_type.orders.count()
        held_count = getattr(ticket_type, "held_count", None)
        if held_count is None:
            held_count = sum(
                ticket_type.holds.filter(
                    status=InventoryHold.Status.ACTIVE,
                    expires_at__gt=timezone.now(),
                ).values_list("quantity", flat=True)
            )
        return max(ticket_type.capacity - sold_count - held_count, 0)


class EventSerializer(serializers.ModelSerializer):
    ticket_types = TicketTypeSerializer(many=True, read_only=True)

    class Meta:
        model = Event
        fields = (
            "id",
            "title",
            "category",
            "description",
            "venue",
            "starts_at",
            "ends_at",
            "image",
            "seating_mode",
            "seat_map_type",
            "status",
            "ticket_types",
        )


class ReservedSectionSerializer(serializers.Serializer):
    level = serializers.CharField(max_length=30)
    section = serializers.CharField(max_length=20)
    row_count = serializers.IntegerField(min_value=1, max_value=100)
    seats_per_row = serializers.IntegerField(min_value=1, max_value=500)
    price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.00"))


class StadiumLayoutSerializer(serializers.Serializer):
    rows_per_section = serializers.IntegerField(min_value=1, max_value=100)
    seats_per_row = serializers.IntegerField(min_value=1, max_value=500)
    lower_price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.00"))
    middle_price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.00"))
    upper_price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.00"))


class TicketTypeInputSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.00"))
    capacity = serializers.IntegerField(min_value=1, max_value=100000)


class HoldRequestSerializer(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=1, max_value=100, default=1)


class CheckoutSerializer(serializers.Serializer):
    hold_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=False,
    )

    def validate_hold_ids(self, hold_ids):
        if len(hold_ids) != len(set(hold_ids)):
            raise serializers.ValidationError("Each reservation may only be checked out once.")
        return hold_ids


class TicketCheckInSerializer(serializers.Serializer):
    ticket_code = serializers.UUIDField()
    event_id = serializers.IntegerField(min_value=1)


class AdminEventCreateSerializer(serializers.ModelSerializer):
    reserved_sections = ReservedSectionSerializer(many=True, required=False, write_only=True)
    stadium_layout = StadiumLayoutSerializer(required=False, write_only=True)
    ticket_types = TicketTypeInputSerializer(many=True, required=False, write_only=True)
    image = serializers.ImageField(required=False, allow_null=True)

    class Meta:
        model = Event
        fields = (
            "id",
            "title",
            "category",
            "description",
            "venue",
            "starts_at",
            "ends_at",
            "image",
            "seating_mode",
            "seat_map_type",
            "status",
            "reserved_sections",
            "stadium_layout",
            "ticket_types",
        )

    def to_internal_value(self, data):
        data = data.dict() if hasattr(data, "dict") else data.copy()
        if data.get("ends_at") == "":
            data["ends_at"] = None
        for field in ("reserved_sections", "stadium_layout", "ticket_types"):
            value = data.get(field)
            if isinstance(value, str):
                try:
                    data[field] = json.loads(value)
                except json.JSONDecodeError as error:
                    raise serializers.ValidationError(
                        {field: "Expected valid JSON data."}
                    ) from error
        return super().to_internal_value(data)

    def validate(self, attrs):
        starts_at = attrs.get("starts_at", getattr(self.instance, "starts_at", None))
        ends_at = attrs.get("ends_at", getattr(self.instance, "ends_at", None))
        if ends_at and starts_at and ends_at <= starts_at:
            raise serializers.ValidationError(
                {"ends_at": "The end time must be after the start time."}
            )

        seating_mode = attrs.get("seating_mode", Event.SeatingMode.GENERAL)
        seat_map_type = attrs.get("seat_map_type", Event.SeatMapType.NONE)
        sections = attrs.get("reserved_sections", [])
        stadium_layout = attrs.get("stadium_layout")
        ticket_types = attrs.get("ticket_types", [])

        if seating_mode == Event.SeatingMode.GENERAL:
            if seat_map_type != Event.SeatMapType.NONE:
                raise serializers.ValidationError(
                    {"seat_map_type": "General admission events do not use a seat map."}
                )
            if sections or stadium_layout:
                raise serializers.ValidationError(
                    {"reserved_sections": "General admission events cannot include reserved seats."}
                )
            if not ticket_types:
                raise serializers.ValidationError(
                    {"ticket_types": "Add at least one ticket type."}
                )
            names = [ticket_type["name"].strip().casefold() for ticket_type in ticket_types]
            if len(names) != len(set(names)):
                raise serializers.ValidationError(
                    {"ticket_types": "Ticket type names must be unique within an event."}
                )
            return attrs

        if ticket_types:
            raise serializers.ValidationError(
                {"ticket_types": "Reserved-seat events cannot include general-admission ticket types."}
            )
        if seat_map_type == Event.SeatMapType.STADIUM:
            if sections or not stadium_layout:
                raise serializers.ValidationError(
                    {"stadium_layout": "Provide the seat layout and prices for each stadium level."}
                )
            total_seats = (
                60
                * stadium_layout["rows_per_section"]
                * stadium_layout["seats_per_row"]
            )
            if total_seats > 20000:
                raise serializers.ValidationError(
                    {"stadium_layout": "A stadium event cannot have more than 20,000 seats."}
                )
            return attrs

        if stadium_layout or not sections:
            raise serializers.ValidationError(
                {"reserved_sections": "Add at least one reserved-seat section."}
            )
        section_keys = [
            (section["level"].strip().casefold(), section["section"].strip().casefold())
            for section in sections
        ]
        if len(section_keys) != len(set(section_keys)):
            raise serializers.ValidationError(
                {"reserved_sections": "Section names must be unique within each level."}
            )
        total_seats = sum(
            section["row_count"] * section["seats_per_row"] for section in sections
        )
        if total_seats > 20000:
            raise serializers.ValidationError(
                {"reserved_sections": "An event cannot have more than 20,000 reserved seats."}
            )
        return attrs

    def validate_image(self, image):
        return validate_event_image(image)

    def create(self, validated_data):
        sections = validated_data.pop("reserved_sections", [])
        stadium_layout = validated_data.pop("stadium_layout", None)
        ticket_types = validated_data.pop("ticket_types", [])

        with transaction.atomic():
            event = Event.objects.create(**validated_data)
            if event.seating_mode == Event.SeatingMode.GENERAL:
                TicketType.objects.bulk_create(
                    [TicketType(event=event, **ticket_type) for ticket_type in ticket_types]
                )
            else:
                seats = self._build_stadium_seats(event, stadium_layout) if stadium_layout else (
                    self._build_section_seats(event, sections)
                )
                Seat.objects.bulk_create(seats, batch_size=1000)
        return event

    @staticmethod
    def _build_section_seats(event, sections):
        for section in sections:
            for row_number in range(1, section["row_count"] + 1):
                row = f"{row_number:02d}"
                for number in range(1, section["seats_per_row"] + 1):
                    yield Seat(
                        event=event,
                        level=section["level"],
                        section=section["section"],
                        row=row,
                        number=number,
                        price=section["price"],
                    )

    @staticmethod
    def _build_stadium_seats(event, layout):
        levels = (
            ("lower", layout["lower_price"]),
            ("middle", layout["middle_price"]),
            ("upper", layout["upper_price"]),
        )
        for level, price in levels:
            for stand in ("N", "E", "S", "W"):
                for section_number in range(1, 6):
                    section = f"{stand}{section_number:02d}"
                    for row_number in range(1, layout["rows_per_section"] + 1):
                        row = f"{row_number:02d}"
                        for number in range(1, layout["seats_per_row"] + 1):
                            yield Seat(
                                event=event,
                                level=level,
                                section=section,
                                row=row,
                                number=number,
                                price=price,
                            )


class EventUpdateSerializer(serializers.ModelSerializer):
    image = serializers.ImageField(required=False, allow_null=True)

    class Meta:
        model = Event
        fields = (
            "id",
            "title",
            "category",
            "description",
            "venue",
            "starts_at",
            "ends_at",
            "image",
            "status",
            "seating_mode",
            "seat_map_type",
        )
        read_only_fields = ("seating_mode", "seat_map_type")

    def to_internal_value(self, data):
        data = data.dict() if hasattr(data, "dict") else data.copy()
        if data.get("ends_at") == "":
            data["ends_at"] = None
        return super().to_internal_value(data)

    def validate(self, attrs):
        starts_at = attrs.get("starts_at", self.instance.starts_at)
        ends_at = attrs.get("ends_at", self.instance.ends_at)
        if ends_at and starts_at and ends_at <= starts_at:
            raise serializers.ValidationError(
                {"ends_at": "The end time must be after the start time."}
            )
        return attrs

    def validate_image(self, image):
        return validate_event_image(image)

    def validate_status(self, status_value):
        if status_value == Event.Status.PUBLISHED:
            if (
                self.instance.seating_mode == Event.SeatingMode.RESERVED
                and not self.instance.seats.exists()
            ):
                raise serializers.ValidationError(
                    "Add reserved-seat inventory before publishing this event."
                )
            if (
                self.instance.seating_mode == Event.SeatingMode.GENERAL
                and not self.instance.ticket_types.exists()
            ):
                raise serializers.ValidationError(
                    "Add ticket types before publishing this event."
                )
        return status_value
