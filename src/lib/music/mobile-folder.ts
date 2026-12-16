import type { FileEntry } from "./scanner";
declare global {
  interface Window {
    LumaFolders?: { choose(): void; release(): void };
  }
}

// The Android picker exposes a temporary, read-only set of numbered streams.
// Keep only metadata in memory until an individual track is being imported.
export async function chooseTree(): Promise<FileEntry[] | null> {
  const status = await new Promise<string>((resolve, reject) => {
    function done(e: Event) {
      resolve((e as CustomEvent<string>).detail);
    }
    window.addEventListener("luma-tree", done, { once: true });
    try {
      window.LumaFolders!.choose();
    } catch (e) {
      window.removeEventListener("luma-tree", done);
      reject(e);
    }
  });
  if (status === "cancel") return null;
  if (status !== "ready") throw Error("Folder not readable");
  const response = await fetch("/_folder/list", { cache: "no-store" });
  if (!response.ok) throw Error("Cannot list folder");
  const names: string[] = await response.json();
  return names.map((path, index) => ({
    path,
    async getFile() {
      const r = await fetch("/_folder/" + index, { cache: "no-store" });
      if (!r.ok) throw Error("Cannot read file");
      const b = await r.blob();
      return new File([b], path.split("/").pop()!, { type: b.type });
    },
  }));
}
