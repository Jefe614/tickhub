from django.core.management.base import BaseCommand
from django.db.models import Count
from django.core.cache import cache

from ...models import Order, Seat


class Command(BaseCommand):
    def handle(self, *args, **o):
        dupes = list(
            Order.objects.filter(seat_id__isnull=False)
            .values("seat_id")
            .annotate(n=Count("id"))
            .filter(n__gt=1)
        )
        self.stdout.write(f"orders before reset: {Order.objects.count()}")
        self.stdout.write(f"oversold seats: {dupes}")
        Order.objects.all().delete()
        Seat.objects.update(is_sold=False)
        cache.clear()
        self.stdout.write("reset")
        
