/** Event planner — hands a file to the browser (same way as „Mitnehmen“ in the tour planner). */
export function evSaveFile(data: string, type: string, name: string): void {
  const url = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
