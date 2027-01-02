from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from rest_framework.authtoken.models import Token


class Command(BaseCommand):
    def add_arguments(self, parser):
        parser.add_argument("--count", type=int, default=500)
        parser.add_argument("--out", default="tokens.txt")

    def handle(self, *args, **o):
        User = get_user_model()
        keys = []
        for i in range(o["count"]):
            u, created = User.objects.get_or_create(username=f"load{i}")
            if created:
                u.set_unusable_password()
                u.save()
            keys.append(Token.objects.get_or_create(user=u)[0].key)
        with open(o["out"], "w") as f:
            f.write("\n".join(keys))
        self.stdout.write(f"{len(keys)} tokens written")