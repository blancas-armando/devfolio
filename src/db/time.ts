/** SQLite saves times in UTC without saying so, and Date would read them as local time */
export function fromDbTime(text: string): Date {
  return new Date(text.endsWith('Z') ? text : `${text.replace(' ', 'T')}Z`);
}
