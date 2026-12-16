"""Create an administrator:  python -m app.create_admin   (it asks for the name and email)"""
import sys

from fastapi import HTTPException
from pydantic import ValidationError

from .db import ensure_indexes, in_memory
from .routes_misc import create_user, first_error
from .schemas import UserIn

if __name__ == "__main__":
    if in_memory:
        sys.exit("MONGO_URL is 'memory', so the account would vanish. Point it at a real MongoDB first.")
    name, email = sys.argv[1:] if len(sys.argv) == 3 else (input("Full name: ").strip(), input("Email: ").strip())
    ensure_indexes()
    try:
        made = create_user(UserIn(role="admin", name=name, email=email))
    except ValidationError as e:
        sys.exit(first_error(e))
    except HTTPException as e:
        sys.exit(e.detail)
    print(f"Created {made['email']}\nTemporary password: {made['temporary_password']}")
    print("You will be asked to change it at first sign-in.")
