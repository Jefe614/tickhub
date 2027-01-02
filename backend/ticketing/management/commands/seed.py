from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.utils import timezone

from ...models import Event, Seat

class Command(BaseCommand):
    def handle(self, *args, **opts):
        event = Event.objects.filter(
            title="Gor Mahia vs AFC Leopards",
            venue="Kasarani",
        ).order_by("id").first()
        if event is None:
            event = Event.objects.create(
                title="Gor Mahia vs AFC Leopards",
                category=Event.Category.SPORTS,
                venue="Kasarani",
                starts_at=timezone.now() + timedelta(days=7),
                seating_mode=Event.SeatingMode.RESERVED,
                seat_map_type=Event.SeatMapType.STADIUM,
                status=Event.Status.PUBLISHED,
            )
        tier_prices = {
            Seat.Level.LOWER: 500,
            Seat.Level.MIDDLE: 350,
            Seat.Level.UPPER: 250,
        }
        stands = ("N", "E", "S", "W")
        for level, price in tier_prices.items():
            for stand in stands:
                for section_number in range(1, 6):
                    for number in range(1, 11):
                        Seat.objects.get_or_create(
                            event=event,
                            level=level,
                            section=f"{stand}{section_number:02d}",
                            row="01",
                            number=number,
                            defaults={"price": price},
                        )
        get_user_model().objects.get_or_create(username="tester")[0].set_password("tester123")
        u = get_user_model().objects.get(username="tester")
        u.set_password("tester123")
        u.save()
        self.stdout.write("seeded")