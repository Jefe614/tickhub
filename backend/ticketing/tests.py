from datetime import timedelta
from decimal import Decimal
from io import BytesIO, StringIO
from pathlib import Path
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APITestCase

from .models import Event, InventoryHold, Order, Seat, TicketType


def event_payload(**overrides):
    payload = {
        "title": "Summer Live",
        "category": "music",
        "description": "A live music night.",
        "venue": "City Hall",
        "starts_at": timezone.now().isoformat(),
        "seating_mode": "general",
        "seat_map_type": "none",
        "status": "published",
        "ticket_types": [
            {"name": "General", "price": "500.00", "capacity": 2},
            {"name": "VIP", "price": "1000.00", "capacity": 1},
        ],
    }
    payload.update(overrides)
    return payload


class EventInventoryApiTests(APITestCase):
    def setUp(self):
        self.customer = get_user_model().objects.create_user(
            username="customer",
            password="test-password",
        )

    def test_reserved_seat_list_includes_tier_and_row(self):
        event = Event.objects.create(
            title="Football",
            category=Event.Category.SPORTS,
            venue="Kasarani",
            starts_at=timezone.now(),
            seating_mode=Event.SeatingMode.RESERVED,
            seat_map_type=Event.SeatMapType.STADIUM,
            status=Event.Status.PUBLISHED,
        )
        lower_seat = Seat.objects.create(
            event=event,
            level=Seat.Level.LOWER,
            section="S01",
            row="01",
            number=1,
            price="500.00",
        )
        Seat.objects.create(
            event=event,
            level=Seat.Level.UPPER,
            section="S01",
            row="01",
            number=1,
            price="250.00",
        )

        response = self.client.get(f"/api/events/{event.id}/seats/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [(seat["level"], seat["row"], seat["number"]) for seat in response.data],
            [("lower", "01", 1), ("upper", "01", 1)],
        )
        self.assertEqual(response.data[0]["id"], lower_seat.id)

    def test_seat_address_is_unique_within_a_tier(self):
        event = Event.objects.create(title="Test event", starts_at=timezone.now())
        Seat.objects.create(
            event=event,
            level=Seat.Level.LOWER,
            section="S01",
            row="01",
            number=1,
            price="500.00",
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Seat.objects.create(
                    event=event,
                    level=Seat.Level.LOWER,
                    section="S01",
                    row="01",
                    number=1,
                    price="500.00",
                )

    def test_staff_can_create_general_admission_event_with_multiple_ticket_types(self):
        staff = get_user_model().objects.create_user(
            username="event-admin",
            password="test-password",
            is_staff=True,
        )
        self.client.force_authenticate(user=staff)

        response = self.client.post("/api/admin/events/", event_payload(), format="json")

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["title"], "Summer Live")
        self.assertEqual(
            [ticket_type["name"] for ticket_type in response.data["ticket_types"]],
            ["General", "VIP"],
        )
        self.assertFalse(Seat.objects.filter(event_id=response.data["id"]).exists())

    def test_reserved_event_can_create_a_standard_stadium_inventory(self):
        staff = get_user_model().objects.create_user(
            username="stadium-admin",
            password="test-password",
            is_staff=True,
        )
        self.client.force_authenticate(user=staff)
        payload = event_payload(
            seating_mode="reserved",
            seat_map_type="stadium",
            ticket_types=[],
            stadium_layout={
                "rows_per_section": 1,
                "seats_per_row": 1,
                "lower_price": "500.00",
                "middle_price": "350.00",
                "upper_price": "250.00",
            },
        )

        response = self.client.post("/api/admin/events/", payload, format="json")

        self.assertEqual(response.status_code, 201, response.data)
        event = Event.objects.get(id=response.data["id"])
        self.assertEqual(event.seats.count(), 60)
        self.assertEqual(event.seat_map_type, Event.SeatMapType.STADIUM)

    def test_draft_events_are_hidden_until_published(self):
        staff = get_user_model().objects.create_user(
            username="draft-admin",
            password="test-password",
            is_staff=True,
        )
        self.client.force_authenticate(user=staff)
        create_response = self.client.post(
            "/api/admin/events/",
            event_payload(status="draft"),
            format="json",
        )
        event_id = create_response.data["id"]
        self.client.force_authenticate(user=self.customer)

        self.assertEqual(self.client.get("/api/events/").data, [])
        self.assertEqual(self.client.get(f"/api/events/{event_id}/").status_code, 404)

        self.client.force_authenticate(user=staff)
        publish_response = self.client.patch(
            f"/api/admin/events/{event_id}/",
            {"status": "published"},
            format="json",
        )
        self.assertEqual(publish_response.status_code, 200)
        self.client.force_authenticate(user=self.customer)
        self.assertEqual(len(self.client.get("/api/events/").data), 1)

    def test_general_admission_sales_respect_capacity_and_snapshot_price(self):
        event = Event.objects.create(
            title="Sold-out show",
            starts_at=timezone.now(),
            seating_mode=Event.SeatingMode.GENERAL,
            status=Event.Status.PUBLISHED,
        )
        ticket_type = TicketType.objects.create(
            event=event,
            name="General",
            price="500.00",
            capacity=1,
        )
        self.client.force_authenticate(user=self.customer)

        first_response = self.client.post(
            f"/api/ticket-types/{ticket_type.id}/buy/",
            format="json",
        )
        ticket_type.price = "900.00"
        ticket_type.save(update_fields=["price"])
        second_response = self.client.post(
            f"/api/ticket-types/{ticket_type.id}/buy/",
            format="json",
        )

        self.assertEqual(first_response.status_code, 201)
        self.assertEqual(second_response.status_code, 409)
        order = Order.objects.get(ticket_type=ticket_type)
        self.assertEqual(str(order.price), "500.00")
        self.assertIsNone(order.seat_id)
        my_orders_response = self.client.get("/api/my-orders/")
        self.assertEqual(my_orders_response.data[0]["ticket_name"], "General")
        self.assertEqual(my_orders_response.data[0]["event_title"], "Sold-out show")

    def test_reserved_seat_hold_blocks_other_users_until_released(self):
        event = Event.objects.create(
            title="Seat hold show",
            starts_at=timezone.now(),
            seating_mode=Event.SeatingMode.RESERVED,
            status=Event.Status.PUBLISHED,
        )
        seat = Seat.objects.create(
            event=event,
            level="Floor",
            section="A",
            row="01",
            number=1,
            price="500.00",
        )
        second_user = get_user_model().objects.create_user(
            username="second-customer",
            password="test-password",
        )
        self.client.force_authenticate(user=self.customer)
        first_hold = self.client.post(f"/api/seats/{seat.id}/hold/")

        self.client.force_authenticate(user=second_user)
        competing_hold = self.client.post(f"/api/seats/{seat.id}/hold/")
        direct_purchase = self.client.post(f"/api/seats/{seat.id}/buy/")

        self.assertEqual(first_hold.status_code, 201)
        self.assertEqual(competing_hold.status_code, 409)
        self.assertEqual(direct_purchase.status_code, 409)
        self.assertFalse(seat.orders.exists())
        seat_list_response = self.client.get(f"/api/events/{event.id}/seats/")
        self.assertTrue(seat_list_response.data[0]["is_held"])

        self.client.force_authenticate(user=self.customer)
        release_response = self.client.delete(f"/api/holds/{first_hold.data['id']}/")
        self.client.force_authenticate(user=second_user)
        second_hold = self.client.post(f"/api/seats/{seat.id}/hold/")

        self.assertEqual(release_response.status_code, 204)
        self.assertEqual(second_hold.status_code, 201)
        self.assertEqual(
            InventoryHold.objects.get(id=first_hold.data["id"]).status,
            InventoryHold.Status.RELEASED,
        )

    def test_general_admission_holds_reserve_capacity_and_show_in_cart(self):
        event = Event.objects.create(
            title="Capacity-limited show",
            starts_at=timezone.now(),
            seating_mode=Event.SeatingMode.GENERAL,
            status=Event.Status.PUBLISHED,
        )
        ticket_type = TicketType.objects.create(
            event=event,
            name="General",
            price="250.00",
            capacity=3,
        )
        second_user = get_user_model().objects.create_user(
            username="second-customer",
            password="test-password",
        )
        self.client.force_authenticate(user=self.customer)
        first_hold = self.client.post(
            f"/api/ticket-types/{ticket_type.id}/hold/",
            {"quantity": 2},
            format="json",
        )

        self.client.force_authenticate(user=second_user)
        oversize_hold = self.client.post(
            f"/api/ticket-types/{ticket_type.id}/hold/",
            {"quantity": 2},
            format="json",
        )
        available_response = self.client.get(f"/api/events/{event.id}/")

        self.assertEqual(first_hold.status_code, 201)
        self.assertEqual(oversize_hold.status_code, 409)
        self.assertEqual(oversize_hold.data["available"], 1)
        self.assertEqual(available_response.data["ticket_types"][0]["held_count"], 2)
        self.assertEqual(available_response.data["ticket_types"][0]["available"], 1)

        direct_purchase = self.client.post(f"/api/ticket-types/{ticket_type.id}/buy/")
        sold_out_purchase = self.client.post(f"/api/ticket-types/{ticket_type.id}/buy/")
        self.assertEqual(direct_purchase.status_code, 201)
        self.assertEqual(sold_out_purchase.status_code, 409)

        self.client.force_authenticate(user=self.customer)
        cart_response = self.client.get("/api/cart/")
        self.assertEqual(cart_response.status_code, 200)
        self.assertEqual(cart_response.data["items"][0]["quantity"], 2)
        self.assertEqual(cart_response.data["items"][0]["subtotal"], Decimal("500.00"))
        self.assertTrue(cart_response.data["items"][0]["expires_at"])

    def test_expired_general_admission_hold_does_not_consume_capacity(self):
        event = Event.objects.create(
            title="Expired hold show",
            starts_at=timezone.now(),
            seating_mode=Event.SeatingMode.GENERAL,
            status=Event.Status.PUBLISHED,
        )
        ticket_type = TicketType.objects.create(
            event=event,
            name="General",
            price="250.00",
            capacity=1,
        )
        InventoryHold.objects.create(
            user=self.customer,
            ticket_type=ticket_type,
            quantity=1,
            price="250.00",
            expires_at=timezone.now() - timedelta(minutes=1),
        )
        self.client.force_authenticate(user=self.customer)

        cart_response = self.client.get("/api/cart/")
        new_hold = self.client.post(
            f"/api/ticket-types/{ticket_type.id}/hold/",
            {"quantity": 1},
            format="json",
        )

        self.assertEqual(cart_response.data["items"], [])
        self.assertEqual(new_hold.status_code, 201)
        self.assertEqual(
            InventoryHold.objects.filter(status=InventoryHold.Status.EXPIRED).count(),
            1,
        )

    def test_checkout_confirms_reserved_and_general_holds_and_is_idempotent(self):
        reserved_event = Event.objects.create(
            title="Reserved checkout show",
            starts_at=timezone.now(),
            seating_mode=Event.SeatingMode.RESERVED,
            status=Event.Status.PUBLISHED,
        )
        seat = Seat.objects.create(
            event=reserved_event,
            level=Seat.Level.LOWER,
            section="A",
            row="01",
            number=1,
            price="700.00",
        )
        general_event = Event.objects.create(
            title="General checkout show",
            starts_at=timezone.now(),
            seating_mode=Event.SeatingMode.GENERAL,
            status=Event.Status.PUBLISHED,
        )
        ticket_type = TicketType.objects.create(
            event=general_event,
            name="Standard",
            price="250.00",
            capacity=2,
        )
        self.client.force_authenticate(user=self.customer)
        seat_hold = self.client.post(f"/api/seats/{seat.id}/hold/")
        general_hold = self.client.post(
            f"/api/ticket-types/{ticket_type.id}/hold/",
            {"quantity": 2},
            format="json",
        )
        payload = {
            "hold_ids": [seat_hold.data["id"], general_hold.data["id"]],
        }

        response = self.client.post("/api/checkout/", payload, format="json")

        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(len(response.data["orders"]), 3)
        self.assertEqual(response.data["total"], Decimal("1200.00"))
        self.assertEqual(
            Order.objects.filter(inventory_hold_id=seat_hold.data["id"]).count(),
            1,
        )
        self.assertEqual(
            Order.objects.filter(inventory_hold_id=general_hold.data["id"]).count(),
            2,
        )
        self.assertEqual(
            set(
                InventoryHold.objects.filter(id__in=payload["hold_ids"])
                .values_list("status", flat=True)
            ),
            {InventoryHold.Status.CONFIRMED},
        )
        seat.refresh_from_db()
        self.assertTrue(seat.is_sold)
        self.assertEqual(self.client.get("/api/cart/").data["items"], [])
        self.assertEqual(len(self.client.get("/api/my-orders/").data), 3)

        retry_response = self.client.post("/api/checkout/", payload, format="json")

        self.assertEqual(retry_response.status_code, 200)
        self.assertEqual(
            [order["id"] for order in retry_response.data["orders"]],
            [order["id"] for order in response.data["orders"]],
        )
        self.assertEqual(Order.objects.count(), 3)

        second_user = get_user_model().objects.create_user(
            username="second-checkout-customer",
            password="test-password",
        )
        self.client.force_authenticate(user=second_user)
        self.assertEqual(self.client.post(f"/api/seats/{seat.id}/buy/").status_code, 409)
        self.assertEqual(
            self.client.post(f"/api/ticket-types/{ticket_type.id}/buy/").status_code,
            409,
        )

    def test_checkout_rejects_foreign_or_expired_holds_without_partial_orders(self):
        event = Event.objects.create(
            title="Checkout validation show",
            starts_at=timezone.now(),
            seating_mode=Event.SeatingMode.RESERVED,
            status=Event.Status.PUBLISHED,
        )
        owned_seat = Seat.objects.create(
            event=event,
            level=Seat.Level.LOWER,
            section="A",
            row="01",
            number=1,
            price="500.00",
        )
        foreign_seat = Seat.objects.create(
            event=event,
            level=Seat.Level.LOWER,
            section="A",
            row="01",
            number=2,
            price="500.00",
        )
        second_user = get_user_model().objects.create_user(
            username="foreign-hold-customer",
            password="test-password",
        )
        self.client.force_authenticate(user=self.customer)
        owned_hold = self.client.post(f"/api/seats/{owned_seat.id}/hold/")
        self.client.force_authenticate(user=second_user)
        foreign_hold = self.client.post(f"/api/seats/{foreign_seat.id}/hold/")
        self.client.force_authenticate(user=self.customer)

        foreign_response = self.client.post(
            "/api/checkout/",
            {"hold_ids": [owned_hold.data["id"], foreign_hold.data["id"]]},
            format="json",
        )

        self.assertEqual(foreign_response.status_code, 404)
        self.assertFalse(Order.objects.exists())
        self.assertEqual(
            InventoryHold.objects.get(id=owned_hold.data["id"]).status,
            InventoryHold.Status.ACTIVE,
        )

        expired_seat = Seat.objects.create(
            event=event,
            level=Seat.Level.LOWER,
            section="A",
            row="01",
            number=3,
            price="500.00",
        )
        expired_hold = InventoryHold.objects.create(
            user=self.customer,
            seat=expired_seat,
            price="500.00",
            expires_at=timezone.now() - timedelta(seconds=1),
        )
        expired_response = self.client.post(
            "/api/checkout/",
            {"hold_ids": [expired_hold.id]},
            format="json",
        )

        self.assertEqual(expired_response.status_code, 409)
        self.assertEqual(
            InventoryHold.objects.get(id=expired_hold.id).status,
            InventoryHold.Status.EXPIRED,
        )
        self.assertFalse(Order.objects.exists())

    def test_seed_creates_section_inventory_and_is_idempotent(self):
        output = StringIO()
        call_command("seed", stdout=output)
        event = Event.objects.get(title="Gor Mahia vs AFC Leopards")

        self.assertEqual(event.seats.count(), 600)
        self.assertEqual(event.status, Event.Status.PUBLISHED)
        self.assertEqual(
            set(event.seats.values_list("section", flat=True)),
            {
                f"{stand}{section_number:02d}"
                for stand in ("N", "E", "S", "W")
                for section_number in range(1, 6)
            },
        )

        call_command("seed", stdout=output)
        self.assertEqual(event.seats.count(), 600)


class AdminDashboardApiTests(APITestCase):
    def setUp(self):
        user_model = get_user_model()
        self.staff = user_model.objects.create_user(
            username="event-admin",
            password="test-password",
            is_staff=True,
        )
        self.customer = user_model.objects.create_user(
            username="customer",
            password="test-password",
        )

    def test_account_endpoint_reports_staff_status(self):
        self.client.force_authenticate(user=self.staff)

        response = self.client.get("/api/me/")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["is_staff"])

    def test_non_staff_cannot_access_admin_endpoints(self):
        self.client.force_authenticate(user=self.customer)

        response = self.client.get("/api/admin/events/")

        self.assertEqual(response.status_code, 403)

    def test_staff_can_update_event_details(self):
        self.client.force_authenticate(user=self.staff)
        create_response = self.client.post(
            "/api/admin/events/",
            event_payload(),
            format="json",
        )
        event_id = create_response.data["id"]

        update_response = self.client.patch(
            f"/api/admin/events/{event_id}/",
            {"venue": "Nyayo Stadium"},
            format="json",
        )

        self.assertEqual(update_response.status_code, 200)
        self.assertEqual(update_response.data["venue"], "Nyayo Stadium")

    def test_staff_can_upload_an_event_cover_image(self):
        self.client.force_authenticate(user=self.staff)
        image_buffer = BytesIO()
        Image.new("RGB", (2, 2), color="green").save(image_buffer, format="PNG")
        image_buffer.seek(0)
        image_file = SimpleUploadedFile(
            "cover.png",
            image_buffer.read(),
            content_type="image/png",
        )
        with TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                response = self.client.post(
                    "/api/admin/events/",
                    {
                        "title": "Image event",
                        "category": "music",
                        "venue": "City Hall",
                        "starts_at": timezone.now().isoformat(),
                        "seating_mode": "general",
                        "seat_map_type": "none",
                        "status": "published",
                        "ticket_types": '[{"name":"General","price":"500.00","capacity":5}]',
                        "image": image_file,
                    },
                    format="multipart",
                )

                self.assertEqual(response.status_code, 201)
                self.assertTrue(response.data["image"].startswith("/media/events/"))
                event = Event.objects.get(id=response.data["id"])
                self.assertTrue(Path(media_root, event.image.name).is_file())
                image_response = self.client.get(response.data["image"])

        self.assertEqual(image_response.status_code, 200)
        self.assertEqual(image_response["Content-Type"], "image/png")

    def test_staff_can_view_both_reserved_and_general_orders(self):
        event = Event.objects.create(
            title="Multi-format festival",
            starts_at=timezone.now(),
            seating_mode=Event.SeatingMode.RESERVED,
            status=Event.Status.PUBLISHED,
        )
        seat = Seat.objects.create(
            event=event,
            level=Seat.Level.LOWER,
            section="S01",
            row="01",
            number=1,
            price="500.00",
        )
        Order.objects.create(user=self.customer, seat=seat, price="500.00")

        general_event = Event.objects.create(
            title="Comedy night",
            starts_at=timezone.now(),
            seating_mode=Event.SeatingMode.GENERAL,
            status=Event.Status.PUBLISHED,
        )
        ticket_type = TicketType.objects.create(
            event=general_event,
            name="Standard",
            price="300.00",
            capacity=20,
        )
        Order.objects.create(user=self.customer, ticket_type=ticket_type, price="300.00")
        self.client.force_authenticate(user=self.staff)

        response = self.client.get("/api/admin/orders/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual({order["ticket_kind"] for order in response.data}, {"reserved", "general"})
        general_order = next(order for order in response.data if order["ticket_kind"] == "general")
        self.assertEqual(general_order["event_title"], "Comedy night")
        self.assertEqual(general_order["ticket_name"], "Standard")

    def test_staff_can_check_in_a_ticket_only_once(self):
        event = Event.objects.create(
            title="Check-in show",
            starts_at=timezone.now(),
            seating_mode=Event.SeatingMode.GENERAL,
            status=Event.Status.PUBLISHED,
        )
        ticket_type = TicketType.objects.create(
            event=event,
            name="Standard",
            price="300.00",
            capacity=20,
        )
        order = Order.objects.create(
            user=self.customer,
            ticket_type=ticket_type,
            price="300.00",
        )
        self.client.force_authenticate(user=self.staff)
        payload = {
            "ticket_code": str(order.ticket_code),
            "event_id": event.id,
        }

        first_response = self.client.post(
            "/api/admin/check-in/",
            payload,
            format="json",
        )

        self.assertEqual(first_response.status_code, 200, first_response.data)
        self.assertEqual(first_response.data["status"], "checked_in")
        self.assertEqual(first_response.data["attendee"], self.customer.username)
        self.assertEqual(first_response.data["ticket"]["event_title"], event.title)
        order.refresh_from_db()
        first_check_in = order.checked_in_at
        self.assertIsNotNone(first_check_in)

        repeat_response = self.client.post(
            "/api/admin/check-in/",
            payload,
            format="json",
        )

        self.assertEqual(repeat_response.status_code, 409)
        self.assertEqual(repeat_response.data["checked_in_at"], first_check_in)
        order.refresh_from_db()
        self.assertEqual(order.checked_in_at, first_check_in)

    def test_check_in_requires_staff_and_matching_event(self):
        event = Event.objects.create(
            title="Check-in validation show",
            starts_at=timezone.now(),
            seating_mode=Event.SeatingMode.GENERAL,
            status=Event.Status.PUBLISHED,
        )
        other_event = Event.objects.create(
            title="Different show",
            starts_at=timezone.now(),
            seating_mode=Event.SeatingMode.GENERAL,
            status=Event.Status.PUBLISHED,
        )
        ticket_type = TicketType.objects.create(
            event=event,
            name="Standard",
            price="300.00",
            capacity=20,
        )
        order = Order.objects.create(
            user=self.customer,
            ticket_type=ticket_type,
            price="300.00",
        )
        payload = {
            "ticket_code": str(order.ticket_code),
            "event_id": event.id,
        }
        self.client.force_authenticate(user=self.customer)

        forbidden_response = self.client.post(
            "/api/admin/check-in/",
            payload,
            format="json",
        )

        self.assertEqual(forbidden_response.status_code, 403)

        self.client.force_authenticate(user=self.staff)
        payload["event_id"] = other_event.id
        mismatched_event_response = self.client.post(
            "/api/admin/check-in/",
            payload,
            format="json",
        )

        self.assertEqual(mismatched_event_response.status_code, 404)
        order.refresh_from_db()
        self.assertIsNone(order.checked_in_at)
