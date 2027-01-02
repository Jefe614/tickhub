from django.db import migrations


OLD_STANDS = {"A": "S", "N": "N", "E": "E", "W": "W"}


def split_existing_stands(apps, schema_editor):
    Seat = apps.get_model("ticketing", "Seat")
    database = schema_editor.connection.alias
    for seat in Seat.objects.using(database).filter(section__in=OLD_STANDS).iterator():
        old_row = int(seat.row)
        seat.section = f"{OLD_STANDS[seat.section]}{old_row:02d}"
        seat.row = "01"
        seat.save(update_fields=["section", "row"])


def restore_existing_stands(apps, schema_editor):
    Seat = apps.get_model("ticketing", "Seat")
    database = schema_editor.connection.alias
    for seat in Seat.objects.using(database).all().iterator():
        if len(seat.section) != 3 or not seat.section[1:].isdigit():
            continue
        prefix, section_number = seat.section[0], seat.section[1:]
        if prefix not in {"N", "E", "S", "W"}:
            continue
        seat.section = "A" if prefix == "S" else prefix
        seat.row = section_number
        seat.save(update_fields=["section", "row"])


class Migration(migrations.Migration):

    dependencies = [
        ("ticketing", "0003_seat_levels_and_rows"),
    ]

    operations = [
        migrations.RunPython(split_existing_stands, restore_existing_stands),
    ]
