from django.urls import path
from rest_framework.authtoken.views import obtain_auth_token

from . import views

urlpatterns = [
    path("token/", obtain_auth_token),
    path("me/", views.current_user),
    path("events/", views.event_list),
    path("events/<int:event_id>/", views.event_detail),
    path("events/<int:event_id>/seats/", views.seat_list),
    path("cart/", views.cart),
    path("checkout/", views.checkout),
    path("seats/<int:seat_id>/hold/", views.hold_seat),
    path("seats/<int:seat_id>/buy/", views.buy),
    path("ticket-types/<int:ticket_type_id>/hold/", views.hold_ticket_type),
    path("ticket-types/<int:ticket_type_id>/buy/", views.buy_ticket_type),
    path("holds/<int:hold_id>/", views.release_hold),
    path("my-orders/", views.my_orders),
    path("admin/events/", views.admin_event_list),
    path("admin/events/<int:event_id>/", views.admin_event_detail),
    path("admin/orders/", views.admin_order_list),
    path("admin/check-in/", views.admin_check_in),
]