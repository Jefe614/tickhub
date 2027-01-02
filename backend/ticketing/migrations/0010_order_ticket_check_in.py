import uuid

from django.db import migrations, models


def populate_ticket_codes(apps, schema_editor):
    Order = apps.get_model("ticketing", "Order")
    database = schema_editor.connection.alias
    pending = []
    for order in Order.objects.using(database).filter(ticket_code__isnull=True).iterator(
        chunk_size=1000,
    ):
        order.ticket_code = uuid.uuid4()
        pending.append(order)
        if len(pending) == 1000:
            Order.objects.using(database).bulk_update(
                pending,
                ["ticket_code"],
                batch_size=1000,
            )
            pending.clear()
    if pending:
        Order.objects.using(database).bulk_update(pending, ["ticket_code"], batch_size=1000)


class Migration(migrations.Migration):

    dependencies = [
        ("ticketing", "0009_order_inventory_hold"),
    ]

    operations = [
        migrations.AddField(
            model_name="order",
            name="ticket_code",
            field=models.UUIDField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name="order",
            name="checked_in_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.RunPython(populate_ticket_codes, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="order",
            name="ticket_code",
            field=models.UUIDField(
                default=uuid.uuid4,
                editable=False,
                unique=True,
            ),
        ),
    ]
