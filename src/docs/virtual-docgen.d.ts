declare module 'virtual:sc-docgen' {
  export interface DocgenProp {
    name: string;
    type: string | null;
    required: boolean;
    defaultValue: string | null;
    description: string;
  }
  export interface DocgenComponent {
    displayName: string;
    description: string;
    filePath: string;
    props: DocgenProp[];
  }
  const docs: Record<string, DocgenComponent>;
  export default docs;
}
