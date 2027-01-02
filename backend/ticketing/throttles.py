import time

from django.conf import settings
from django.core.cache import cache
from rest_framework.throttling import BaseThrottle


class BuyThrottle(BaseThrottle):
    scope = "buy"

    def allow_request(self, request, view):
        limit = settings.BUY_RATE_LIMIT
        window = settings.BUY_RATE_WINDOW
        ident = request.user.pk if request.user.is_authenticated else self.get_ident(request)

        now = int(time.time())
        bucket = now // window
        key = f"rl:{self.scope}:{ident}:{bucket}"

        cache.add(key, 0, timeout=window)  # SET NX with expiry
        count = cache.incr(key)            # atomic INCR

        self.retry_after = window - (now % window)
        return count <= limit

    def wait(self):
        return self.retry_after  # DRF sends this as the Retry-After header