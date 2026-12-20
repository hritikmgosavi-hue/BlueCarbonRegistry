
from pymongo import MongoClient
from django.conf import settings

# MongoDB client configured for replica set transactions
client = MongoClient(
    settings.MONGODB_URI,
    replicaSet="rs0",
    serverSelectionTimeoutMS=5000,
    retryWrites=True,
)

# Select database
db = client[settings.MONGODB_DATABASE]


def check_mongodb_connection():
    """Check MongoDB connectivity and primary availability."""
    client.admin.command("ping")

    # Confirm that the replica set has an elected primary
    status = client.admin.command("hello")

    if not status.get("isWritablePrimary", False):
        raise RuntimeError("MongoDB replica set has no available primary.")

    return True
