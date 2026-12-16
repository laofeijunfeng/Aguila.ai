/** 与服务端 @IsEmail()（validator.js 默认要求域名带后缀）一致：恰好一个 @，两侧非空，没有空白，域名至少有一个点。 */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
