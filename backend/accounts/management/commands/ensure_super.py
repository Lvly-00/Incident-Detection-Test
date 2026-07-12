import os
from django.core.management.base import BaseCommand
from accounts.models import User


class Command(BaseCommand):
    help = "Create default superuser if none exists"

    def handle(self, *args, **options):
        username = os.environ.get("DJANGO_SUPERUSER_USERNAME", "admin")
        email = os.environ.get("DJANGO_SUPERUSER_EMAIL", "admin@example.com")
        password = os.environ.get("DJANGO_SUPERUSER_PASSWORD", "admin1234")

        existing = User.objects.filter(username=username).first()
        if existing:
            if not existing.check_password(password):
                existing.set_password(password)
                existing.is_superuser = True
                existing.is_staff = True
                existing.save()
                self.stdout.write(self.style.WARNING(f"Superuser '{username}' password was wrong — reset"))
            else:
                self.stdout.write(self.style.SUCCESS("Superuser already exists"))
            return

        User.objects.create_superuser(
            username=username,
            email=email,
            password=password,
        )
        self.stdout.write(self.style.SUCCESS(f"Superuser '{username}' created"))
