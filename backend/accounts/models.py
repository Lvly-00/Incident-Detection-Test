from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    class Role(models.TextChoices):
        ADMIN = "Admin", "Admin"
        OPERATOR = "Operator", "Operator"
        VIEWER = "Viewer", "Viewer"

    role = models.CharField(
        max_length=20, choices=Role.choices, default=Role.VIEWER
    )
    phone_number = models.CharField(max_length=20, blank=True, default="")
    barangay_zone = models.ForeignKey(
        "zones.Zone",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="users",
    )

    class Meta:
        verbose_name = "User"
        verbose_name_plural = "Users"

    def __str__(self) -> str:
        return self.get_full_name() or self.username
