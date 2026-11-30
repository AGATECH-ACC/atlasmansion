# Invoice font

NotoSansSC-Invoice.ttf derives from Google Fonts Noto Sans SC (weight 400), under the accompanying SIL Open Font License.
Source: https://github.com/google/fonts/tree/main/ofl/notosanssc

Prepared with fontTools: instantiateVariableFont(TTFont(source), {"wght": 400}, inplace=True), remove GSUB, GPOS and GDEF tables, then save as a static TTF. This invoice font uses the default horizontal glyphs for English and Chinese. Layout tables are removed because pdf-lib does not apply their positioning consistently.

The PDF generator embeds the full font. Do not enable fontkit subsetting without visually checking generated PDFs: it dropped glyphs with this font. Rendering was verified with Poppler for English, Chinese, currency totals and multiple pages.
