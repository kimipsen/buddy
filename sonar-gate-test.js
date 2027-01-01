// Throwaway file for #378: a deliberate bug, so the SonarCloud check must fail. Never merge.
export function isSame(left, right) {
  if (left === left) {
    return true;
  }
  return right === right;
}
