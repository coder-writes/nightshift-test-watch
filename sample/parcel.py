"""Price small parcel orders using integer cents."""


def batch_count(items: int, capacity: int) -> int:
    """Return the number of batches needed for a given item count and capacity.

    Reject negative items or non-positive capacity with ValueError.
    Returns 0 for zero items.
    """
    if items < 0 or capacity <= 0:
        raise ValueError("Items cannot be negative and capacity must be positive")
    if items == 0:
        return 0
    return (items + capacity - 1) // capacity


def shipping_cents(weight_grams: int, remote: bool = False) -> int:
    """Calculate shipping cost in cents based on weight and remote delivery status.

    Reject weight <= 0 or > 5000 grams with ValueError.
    """
    if weight_grams <= 0 or weight_grams > 5000:
        raise ValueError("Weight must be between 1 and 5000 grams")

    if weight_grams <= 500:
        base = 299
    elif weight_grams <= 2000:
        base = 599
    else:
        base = 899

    return base + 250 if remote else base
