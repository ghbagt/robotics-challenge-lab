export const courseFigurePath = /^\/(?:assets\/lessons|course-figures\/[a-z0-9-]+)\/[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp)$/i;

export function isCourseFigurePath(path) {
  return typeof path === 'string' && courseFigurePath.test(path) && !path.includes('..');
}
