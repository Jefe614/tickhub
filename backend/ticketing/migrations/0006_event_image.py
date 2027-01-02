from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("ticketing", "0005_generic_events_and_ticket_types"),
    ]

    operations = [
        migrations.AddField(
            model_name="event",
            name="image",
            field=models.ImageField(blank=True, null=True, upload_to="events/"),
        ),
    ]
