from django.db import migrations, models


def distribute_existing_seats(apps, schema_editor):
    Seat = apps.get_model("ticketing", "Seat")
    database = schema_editor.connection.alias
    for seat in Seat.objects.using(database).all().iterator():
        old_number = seat.number
        seat.row = f"{(old_number - 1) // 10 + 1:02d}"
        seat.number = (old_number - 1) % 10 + 1
        seat.save(update_fields=["row", "number"])


def flatten_seat_rows(apps, schema_editor):
    Seat = apps.get_model("ticketing", "Seat")
    database = schema_editor.connection.alias
    locations = (
        Seat.objects.using(database)
        .values_list("match_id", "section")
        .distinct()
    )
    for match_id, section in locations:
        seats = Seat.objects.using(database).filter(
            match_id=match_id,
            section=section,
        ).order_by("level", "row", "number", "id")
        for number, seat in enumerate(seats.iterator(), start=1):
            seat.number = number
            seat.save(update_fields=["number"])


class Migration(migrations.Migration):

    dependencies = [
        ("ticketing", "0002_order_one_order_per_seat"),
    ]

    operations = [
        migrations.AlterUniqueTogether(
            name="seat",
            unique_together=set(),
        ),
        migrations.AddField(
            model_name="seat",
            name="level",
            field=models.CharField(
                choices=[
                    ("lower", "Lower level"),
                    ("middle", "Middle level"),
                    ("upper", "Upper level"),
                ],
                default="lower",
                max_length=10,
            ),
        ),
        migrations.AddField(
            model_name="seat",
            name="row",
            field=models.CharField(default="01", max_length=5),
        ),
        migrations.RunPython(distribute_existing_seats, flatten_seat_rows),
        migrations.AddConstraint(
            model_name="seat",
            constraint=models.UniqueConstraint(
                fields=("match", "level", "section", "row", "number"),
                name="unique_seat_location",
            ),
        ),
    ]
