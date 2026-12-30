declare module 'virtual:sc-main-config' {
  const config: {
    stories: string[];
    refs: Record<string, { title?: string; url: string; expanded?: boolean }>;
    base: string;
    docsAutodocs: boolean | 'tag';
  };
  export default config;
}

declare module 'virtual:sc-preview-files' {
  export const previewFiles: Record<string, { default?: unknown }>;
}

declare module 'virtual:sc-json-files' {
  export const jsonStoryFiles: Record<string, { default?: unknown }>;
}

declare module 'virtual:sc-mdx-files' {
  export const mdxFiles: Record<string, string>;
}

declare module 'virtual:sc-plugin-files' {
  export const externalPlugins: Record<string, Record<string, unknown>>;
}

declare module 'virtual:sc-story-files' {
  export const nativeStoryFiles: Record<string, { meta?: unknown }>;
  export const csfStoryFiles: Record<string, Record<string, unknown>>;
  export const csfRawStoryFiles: Record<string, string>;
}