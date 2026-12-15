/** 取首个字符当头像字：按码点取（emoji / 生僻字不会截成半个），拉丁字母转大写；空串给「?」。 */
export function initialOf(text: string): string {
  return Array.from(text.trim())[0]?.toUpperCase() ?? "?";
}
