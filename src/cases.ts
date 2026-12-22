export const cases = [
  {
    id: "empty-batch", target: "batch_count", name: "Zero items",
    scenario: "Assert that batch_count(0, 4) returns 0."
  },
  {
    id: "invalid-batch", target: "batch_count", name: "Invalid capacity or count",
    scenario: "Assert separately that batch_count(4, 0) and batch_count(-1, 5) raise ValueError."
  },
  {
    id: "weight-boundary", target: "shipping_cents", name: "Medium and heavy weight boundaries",
    scenario: "Assert that shipping_cents(501) and shipping_cents(2000) return 599 and shipping_cents(2001) returns 899."
  },
  {
    id: "remote-surcharge", target: "shipping_cents", name: "Remote destination surcharge",
    scenario: "Assert that shipping_cents(500, remote=True) returns 549."
  },
  {
    id: "invalid-weight", target: "shipping_cents", name: "Invalid parcel weights",
    scenario: "Assert separately that shipping_cents(0) and shipping_cents(5001) raise ValueError."
  }
] as const;

export type Case = typeof cases[number];
export type Plan = { caseId: string; why: string };
