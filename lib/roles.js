// The two user levels. The database keeps its original short keys, so existing accounts carry on
// unchanged: 'admin' is shown as Owner / developer and 'staff' is shown as Admin.
export const ROLES = [
  { key: 'staff', label: 'Admin', can: 'Leads, quotes, bookings, calendar, messages and their own account' },
  { key: 'admin', label: 'Owner / developer', can: 'Everything, including the live dashboard, invoices, staff accounts and settings' },
];

export const roleLabel = (key) => ROLES.find((r) => r.key === key)?.label || key;
export const isOwner = (user) => user?.role === 'admin';
