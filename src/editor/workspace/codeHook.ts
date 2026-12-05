// (how the Code window asks the Workspace to open a node: set by createWorkspace)
export const openCodeHook: { open?: (id: string) => void; node?: (id: string) => void } = {};
