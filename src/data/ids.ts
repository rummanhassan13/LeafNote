/** Small, dependency-free unique id generator (RFC 4122 v4 shape). */
export function newId(prefix?: string): string {
  const hex = (n: number) =>
    Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  const id = `${hex(8)}-${hex(4)}-4${hex(3)}-${['8', '9', 'a', 'b'][Math.floor(Math.random() * 4)]}${hex(3)}-${hex(12)}`;
  return prefix ? `${prefix}_${id}` : id;
}
