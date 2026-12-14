# AdLucem user guide

AdLucem designs a sundial for a place and a surface, shows its shadow, and exports a drawing at true scale. This guide follows a first dial from start to a printed sheet.

Open the web version at https://edemaistre.github.io/adlucem/ or install a desktop app from the [latest release](https://github.com/edemaistre/adlucem/releases/latest). Nothing is uploaded and no account is needed: your dials are kept in the browser or app on your computer.

A 2 min 38 video tutorial covers the same path: [watch it](https://github.com/edemaistre/adlucem/releases/download/v0.1.1/AdLucem-tutorial.mp4) (a [version without on-screen text](https://github.com/edemaistre/adlucem/releases/download/v0.1.1/AdLucem-tutorial-clean.mp4) is also available).

## 1. First launch

A three-page introduction explains what the app does, the difference between Guided and Expert, and that your work stays on your computer. The last page offers two buttons: **Guided: step by step** (recommended for a first dial) and **Expert: all settings**. You can reopen the introduction later from the settings menu (the round icon at the top right).

![Introduction](images/intro-1.png)

## 2. Make a dial in Guided mode

The steps are listed on the left. Each step asks one question, the dial and the time bar stay visible on the right, and every choice redraws the dial. The starting values already give a dial you can print, so you can jump to Export at any time.

1. **Place.** Type a place name, latitude and longitude, or press **Use my location** (the browser asks permission; the position stays on your computer). The time zone is taken from the browser. Latitude is positive in the north, longitude is positive in the east.
2. **Wall or plane.** Choose the kind of surface: horizontal (flat on a table or pedestal), vertical facing the equator, vertical declining (a wall that does not face due south or north, you give the angle), inclined declining (a roof plane or leaning wall), polar, equatorial or meridian. Changing the type later keeps your place, name and language, and Undo brings the previous dial back.
3. **Size and shape.** Overall size and outline of the plate.
4. **Lines.** Which lines the dial carries (hour lines, date curves for solstices and equinoxes, text) and which time it shows.
5. **Gnomon.** The part that casts the shadow. Its tip, the nodus, is the point whose shadow tells the time and the date. The gnomon size sets the size of the curves.
6. **Preview.** A summary and the dial at the date and time you choose.
7. **Export.** Download the files (section 5).

![Choose the kind of surface](images/guided-type.png)

A small **(?)** next to a setting opens a short explanation. The steps column can be collapsed with the chevron at its top to give more room to the dial.

## 3. Watch the shadow

The bar under the drawing sets the date and the time of day. **Now** returns to the current time, **Day** plays the day and **Year** plays the year. The readout shows the apparent solar time, your watch time, the equation of time and the Sun's altitude and azimuth.

**3D** (tab above the drawing) shows the plate, the gnomon, the Sun and the shadow in space. Drag to turn, scroll to zoom, **Reset view** to come back.

![3D view](images/view-3d.png)

**Dial and watch** compares what the dial reads with what a watch shows, and explains the gap (equation of time, longitude within the time zone, daylight saving).

## 4. Expert mode

Switch with **Guided / Expert** at the top. Expert lists every setting in a rail on the left: Place, Wall, Outline, Gnomon, Time, Lines, Layout, Instruments, Orientation. The Wall section also holds the dial type. The **Instruments** section adds other kinds of sundial (analemmatic, shepherd, bifilar, equatorial ring) and a solver.

![Expert mode](images/expert.png)

## 5. Export and print at true scale

Press **Export** at the top right.

![Export dialog](images/export.png)

- **PDF (true scale)**: the drawing split over sheets of the paper size you choose, with an overlap and alignment marks. The dialog tells you how many sheets are needed. **Print at 100 percent ("actual size") and never choose "fit to page"**, otherwise the dial is not at scale. Measure the printed scale bar once to check.
- **SVG** and **DXF**: vector files for cutting, engraving or a CAD program.
- **CSV**: the coordinates of the lines.
- **Gnomon template** (SVG or PDF 1:1): to cut the gnomon.
- **Build and install sheet (PDF)**: dimensions, style angle, alignment steps, how to read the dial and the equation of time.

For a wall or tilted plane, the installation sheet explains how to align the plate. A dial is only right if it is installed at the orientation you entered: measure the wall's declination with a compass and a known south, or with the Sun itself.

## 6. Keep, copy and share dials

The name at the top left opens the dial menu.

![Dial menu](images/dial-menu.png)

- **Rename**, **Duplicate** (keeps a copy named "... (copy)" under *My dials*), **Export** and **Share**.
- **Share** copies a link that holds the whole dial. Anyone who opens it gets a copy.
- **My dials** lists the dials you kept in this browser. Opening one replaces the current dial, and Undo brings it back.
- **New dial...** starts from a type of your choice. **Delete this dial...** asks for confirmation.

The dial you are working on is saved automatically in this browser or app. To move it to another computer, export it as a file or send a share link.

## 7. Settings, language, theme, your data

The round icon at the top right opens the settings menu: language (English, French, Spanish, German or Italian, shown as EN FR ES DE IT), theme (light, dark or follow the system), the introduction, the About page and **Erase all data**, which removes every dial and preference stored by AdLucem on this computer. Files you already downloaded are not touched.

## 8. Phones and tablets

On a narrow screen the steps become a bar on top and the mode switch, Undo, Redo, Share and Export move into the **Mode and actions** menu.

## Good to know

- The astronomy is computed locally and checked against JPL Horizons; see the README for the status of the checks. Nothing has been compared with the real Sun on a printed dial yet, so check your first print against a known time before cutting expensive material.
- Without an Internet connection the app works once it has loaded: the web version installs itself for offline use after the first visit, and the desktop apps never need a connection.
- Problems and ideas: [open an issue](https://github.com/edemaistre/adlucem/issues).
