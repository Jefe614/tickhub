import itertools
import random

from locust import FastHttpUser, constant, task

_tokens = itertools.cycle(open("tokens.txt").read().split())


class Buyer(FastHttpUser):
    wait_time = constant(0)

    def on_start(self):
        self.token = next(_tokens)

    @task
    def buy(self):
        seat_id = random.randint(1, 50)
        with self.client.post(
            f"/api/seats/{seat_id}/buy/",
            headers={"Authorization": f"Token {self.token}"},
            name="buy random seat",
            catch_response=True,
        ) as r:
            if r.status_code in (201, 409, 429):
                r.success()
            else:
                r.failure(f"{r.status_code} {getattr(r, 'error', '')}")