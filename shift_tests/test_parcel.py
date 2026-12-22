from sample.parcel import batch_count, shipping_cents


def test_partial_batch_requires_another_batch():
    assert batch_count(11, 5) == 3


def test_light_parcel():
    assert shipping_cents(200) == 299
