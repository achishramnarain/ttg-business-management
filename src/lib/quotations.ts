export function formatContractTerm(months: number): string {
  return months === 0 ? 'Month-to-month' : `${months} months`;
}
