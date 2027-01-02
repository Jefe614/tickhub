import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q


class Event(models.Model):
    class Category(models.TextChoices):
        SPORTS = "sports", "Sports"
        MUSIC = "music", "Music"
        THEATRE = "theatre", "Theatre"
        COMEDY = "comedy", "Comedy"
        FESTIVAL = "festival", "Festival"
        CONFERENCE = "conference", "Conference"
        OTHER = "other", "Other"

    class SeatingMode(models.TextChoices):
        RESERVED = "reserved", "Reserved seating"
        GENERAL = "general", "General admission"

    class SeatMapType(models.TextChoices):
        NONE = "none", "No stadium map"
        STADIUM = "stadium", "Stadium map"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"

    title = models.CharField(max_length=200)
    category = models.CharField(max_length=20, choices=Category.choices, default=Category.OTHER)
    description = models.TextField(blank=True)
    venue = models.CharField(max_length=150, blank=True)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField(blank=True, null=True)
    image = models.ImageField(upload_to="events/", blank=True, null=True)
    seating_mode = models.CharField(
        max_length=10,
        choices=SeatingMode.choices,
        default=SeatingMode.GENERAL,
    )
    seat_map_type = models.CharField(
        max_length=10,
        choices=SeatMapType.choices,
        default=SeatMapType.NONE,
    )
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)

    def __str__(self):
        return self.title

class Seat(models.Model):
    class Level(models.TextChoices):
        LOWER = "lower", "Lower level"
        MIDDLE = "middle", "Middle level"
        UPPER = "upper", "Upper level"

    event = models.ForeignKey(Event, related_name="seats", on_delete=models.CASCADE)
    level = models.CharField(max_length=30, default=Level.LOWER)
    section = models.CharField(max_length=20)
    row = models.CharField(max_length=5, default="01")
    number = models.PositiveIntegerField()
    price = models.DecimalField(max_digits=10, decimal_places=2)
    is_sold = models.BooleanField(default=False)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["event", "level", "section", "row", "number"],
                name="unique_seat_location",
            ),
        ]


class TicketType(models.Model):
    event = models.ForeignKey(Event, related_name="ticket_types", on_delete=models.CASCADE)
    name = models.CharField(max_length=100)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    capacity = models.PositiveIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["event", "name"], name="unique_ticket_type_name"),
        ]

    def __str__(self):
        return f"{self.event}: {self.name}"


class InventoryHold(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        EXPIRED = "expired", "Expired"
        RELEASED = "released", "Released"
        CONFIRMED = "confirmed", "Confirmed"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name="inventory_holds",
        on_delete=models.CASCADE,
    )
    seat = models.ForeignKey(
        Seat,
        related_name="holds",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
    )
    ticket_type = models.ForeignKey(
        TicketType,
        related_name="holds",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
    )
    quantity = models.PositiveIntegerField(default=1)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    status = models.CharField(
        max_length=10,
        choices=Status.choices,
        default=Status.ACTIVE,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(seat__isnull=False, ticket_type__isnull=True, quantity=1)
                    | Q(seat__isnull=True, ticket_type__isnull=False)
                ),
                name="hold_has_one_inventory_source",
            ),
        ]


class Order(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    inventory_hold = models.ForeignKey(
        InventoryHold,
        related_name="orders",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    ticket_code = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    checked_in_at = models.DateTimeField(null=True, blank=True)
    seat = models.ForeignKey(Seat, related_name="orders", null=True, blank=True, on_delete=models.CASCADE)
    ticket_type = models.ForeignKey(
        TicketType,
        related_name="orders",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
    )
    price = models.DecimalField(max_digits=10, decimal_places=2)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["seat"], name="one_order_per_seat"),
            models.CheckConstraint(
                condition=(
                    Q(seat__isnull=False, ticket_type__isnull=True)
                    | Q(seat__isnull=True, ticket_type__isnull=False)
                ),
                name="order_has_one_ticket_source",
            ),
        ]