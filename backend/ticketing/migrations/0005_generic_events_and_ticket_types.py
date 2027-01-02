from decimal import Decimal

import django.db.models.deletion
from django.db import migrations, models
from django.db.models import Q


def convert_legacy_matches(apps, schema_editor):
    Match = apps.get_model("ticketing", "Match")
    database = schema_editor.connection.alias
    for match in Match.objects.using(database).all().iterator():
        match.title = f"{match.home_team} vs {match.away_team}"
        match.category = "sports"
        match.seating_mode = "reserved"
        match.seat_map_type = "stadium"
        match.status = "published"
        match.save(
            update_fields=["title", "category", "seating_mode", "seat_map_type", "status"]
        )


def snapshot_existing_order_prices(apps, schema_editor):
    Order = apps.get_model("ticketing", "Order")
    database = schema_editor.connection.alias
    for order in Order.objects.using(database).select_related("seat").iterator():
        order.price = order.seat.price if order.seat_id else Decimal("0.00")
        order.save(update_fields=["price"])


class Migration(migrations.Migration):
    dependencies = [
        ("ticketing", "0004_split_stands_into_sections"),
    ]

    operations = [
        migrations.RenameField(
            model_name="match",
            old_name="kickoff",
            new_name="starts_at",
        ),
        migrations.AddField(
            model_name="match",
            name="ends_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="match",
            name="title",
            field=models.CharField(default="", max_length=200),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name="match",
            name="category",
            field=models.CharField(
                choices=[
                    ("sports", "Sports"),
                    ("music", "Music"),
                    ("theatre", "Theatre"),
                    ("comedy", "Comedy"),
                    ("festival", "Festival"),
                    ("conference", "Conference"),
                    ("other", "Other"),
                ],
                default="other",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="match",
            name="description",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.AddField(
            model_name="match",
            name="seating_mode",
            field=models.CharField(
                choices=[("reserved", "Reserved seating"), ("general", "General admission")],
                default="general",
                max_length=10,
            ),
        ),
        migrations.AddField(
            model_name="match",
            name="seat_map_type",
            field=models.CharField(
                choices=[("none", "No stadium map"), ("stadium", "Stadium map")],
                default="none",
                max_length=10,
            ),
        ),
        migrations.AddField(
            model_name="match",
            name="status",
            field=models.CharField(
                choices=[("draft", "Draft"), ("published", "Published")],
                default="draft",
                max_length=10,
            ),
        ),
        migrations.RunPython(convert_legacy_matches, migrations.RunPython.noop),
        migrations.RemoveField(
            model_name="match",
            name="away_team",
        ),
        migrations.RemoveField(
            model_name="match",
            name="home_team",
        ),
        migrations.RenameModel(
            old_name="Match",
            new_name="Event",
        ),
        migrations.RenameField(
            model_name="seat",
            old_name="match",
            new_name="event",
        ),
        migrations.AlterField(
            model_name="event",
            name="venue",
            field=models.CharField(blank=True, max_length=150),
        ),
        migrations.AlterField(
            model_name="event",
            name="description",
            field=models.TextField(blank=True),
        ),
        migrations.AlterField(
            model_name="seat",
            name="level",
            field=models.CharField(default="lower", max_length=30),
        ),
        migrations.CreateModel(
            name="TicketType",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("name", models.CharField(max_length=100)),
                ("price", models.DecimalField(decimal_places=2, max_digits=10)),
                ("capacity", models.PositiveIntegerField()),
                (
                    "event",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="ticket_types",
                        to="ticketing.event",
                    ),
                ),
            ],
        ),
        migrations.AddConstraint(
            model_name="tickettype",
            constraint=models.UniqueConstraint(
                fields=("event", "name"),
                name="unique_ticket_type_name",
            ),
        ),
        migrations.AlterField(
            model_name="order",
            name="seat",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="orders",
                to="ticketing.seat",
            ),
        ),
        migrations.AddField(
            model_name="order",
            name="ticket_type",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="orders",
                to="ticketing.tickettype",
            ),
        ),
        migrations.AddField(
            model_name="order",
            name="price",
            field=models.DecimalField(decimal_places=2, default=Decimal("0.00"), max_digits=10),
            preserve_default=False,
        ),
        migrations.RunPython(snapshot_existing_order_prices, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="order",
            constraint=models.CheckConstraint(
                condition=(
                    Q(seat__isnull=False, ticket_type__isnull=True)
                    | Q(seat__isnull=True, ticket_type__isnull=False)
                ),
                name="order_has_one_ticket_source",
            ),
        ),
    ]
