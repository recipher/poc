// What a ZIP may not hold, by name: what runs when it's opened, on Windows,
// a Mac or Linux.

const programs = `
  exe com scr pif cpl msi msp mst msix msixbundle appx appxbundle application
  appref-ms gadget dll sys drv ocx xll wll app pkg mpkg dmg deb rpm appimage
  elf so dylib apk ipa jar class jnlp iso img vhd vhdx
`;

const scripts = `
  bat cmd ps1 ps1xml ps2 psc1 psd1 psm1 vb vbs vbe js jse mjs cjs ws wsf wsc
  wsh hta sct shb shs sh bash zsh csh ksh fish command tool terminal
  scpt scptd applescript workflow action py pyc pyw pyz pl rb php lua reg inf
  lnk url webloc desktop scf msc chm hlp settingcontent-ms library-ms
  search-ms searchconnector-ms
`;

/** Office's files that may hold macros and say so, and Access's. */
const withMacros = `
  docm dotm xlsm xltm xlsb xlam xla xlm pptm potm ppam ppsm ppa sldm slk iqy
  accdb accde accdr accda mdb mde mda ade adp
`;

const extensions = new Set(
  [programs, scripts, withMacros].flatMap((list) => list.trim().split(/\s+/)),
);

/** A Mac's programs and installers may be folders. */
const folderExtensions = new Set(
  "app pkg mpkg scptd workflow action".split(" "),
);

/** Where an Office file keeps its macros. */
const macros = "vbaproject.bin";

/** The extension Windows goes by: it drops any dots and spaces at the end. */
const extensionOf = (name: string) =>
  /\.([^.]*)$/.exec(name.replace(/[. ]+$/, ""))?.[1] ?? "";

/** Whether the file a ZIP calls `path` is a program, a script or has macros. */
export function isProgram(path: string): boolean {
  const parts = path.toLowerCase().split(/[/\\]/);
  // Empty for a folder, as its path ends in a slash.
  const name = parts.pop()!;
  return (
    name === macros ||
    // A colon ends a name on Windows.
    name.split(":").some((part) => extensions.has(extensionOf(part))) ||
    parts.some((folder) => folderExtensions.has(extensionOf(folder)))
  );
}
