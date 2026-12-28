// A result that belongs to one child, so a handler that runs after the page has moved on to another
// child can tell whose it is and drop it instead of applying it to the wrong child.
export interface ChildResult<T> {
  readonly childId: string;
  readonly value: T;
}
