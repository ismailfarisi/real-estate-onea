/** An area guide's title without its opening words: "Living in Dubai Marina" is "Dubai Marina" on a tile. */
export const shortTitle = (title: string) => title.replace(/^(Living in |العيش في |السكن في )/, '');
