const beijingDate = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium' });
const beijingDateTime = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short' });

export function noticePublicationDate(notice, showTime = false) {
  const value = [notice.publishedAt, notice.date, notice.createdAt].find(item =>
    typeof item === 'string' && Number.isFinite(Date.parse(item)));
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { value, label: value };
  const date = new Date(value);
  return { value: date.toISOString(), label: (showTime ? beijingDateTime : beijingDate).format(date) };
}

export function noticeCorrectionDate(notice, showTime = false) {
  return notice.correctedAt ? noticePublicationDate({ publishedAt: notice.correctedAt }, showTime) : null;
}
