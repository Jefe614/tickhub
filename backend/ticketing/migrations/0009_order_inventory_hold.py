import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("ticketing", "0008_remove_seat_unique_seat_location_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="order",
            name="inventory_hold",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="orders",
                to="ticketing.inventoryhold",
            ),
        ),
    ]
