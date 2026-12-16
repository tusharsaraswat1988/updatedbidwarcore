import { loadGoogleSheetsTokens, saveGoogleSheetsTokens } from "./google-sheets-token-store.js";
import { GOOGLE_SHEETS_SCOPES } from "./google-oauth-scopes.js";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
const PLAYERS_TAB = "Players";

/** BidWar primary amber/gold (hsl 43 96% 56%) and dark foreground (hsl 240 10% 4%). */
const HEADER_BG = { red: 0.984, green: 0.749, blue: 0.141 };
const HEADER_FG = { red: 0.039, green: 0.039, blue: 0.059 };

export { GOOGLE_SHEETS_SCOPES };
export {
  GOOGLE_SEARCH_CONSOLE_SCOPE,
  hasGoogleOAuthScope,
  parseGoogleOAuthScopes,
} from "./google-oauth-scopes.js";

export class GoogleSheetsTokenExpiredError extends Error {
  constructor() {
    super("GOOGLE_SHEETS_TOKEN_EXPIRED");
    this.name = "GoogleSheetsTokenExpiredError";
  }
}

export class GoogleSheetsNotConnectedError extends Error {
  constructor() {
    super("GOOGLE_SHEETS_NOT_CONNECTED");
    this.name = "GoogleSheetsNotConnectedError";
  }
}

function columnIndexToLetter(index: number): string {
  let n = index;
  let label = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

async function exchangeRefreshToken(refreshToken: string): Promise<{ access_token: string; expires_in: number }> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth is not configured.");
  }

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  const body = await res.json() as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !body.access_token) {
    if (body.error === "invalid_grant") {
      throw new GoogleSheetsTokenExpiredError();
    }
    throw new Error(body.error ?? "Failed to refresh Google access token.");
  }
  return { access_token: body.access_token, expires_in: body.expires_in ?? 3600 };
}

export async function getValidAccessToken(ownerKey: string): Promise<string> {
  const stored = await loadGoogleSheetsTokens(ownerKey);
  if (!stored?.refreshToken) {
    throw new GoogleSheetsNotConnectedError();
  }

  const now = Date.now();
  const expiryMs = stored.tokenExpiry?.getTime() ?? 0;
  if (stored.accessToken && expiryMs > now + 60_000) {
    return stored.accessToken;
  }

  try {
    const refreshed = await exchangeRefreshToken(stored.refreshToken);
    const tokenExpiry = new Date(now + refreshed.expires_in * 1000);
    await saveGoogleSheetsTokens(ownerKey, {
      ...stored,
      accessToken: refreshed.access_token,
      tokenExpiry,
    });
    return refreshed.access_token;
  } catch (err) {
    if (err instanceof GoogleSheetsTokenExpiredError) throw err;
    throw err;
  }
}

const URL_COLUMN_HEADERS = new Set([
  "Photo URL",
  "Payment Screenshot URL",
  "CricHero URL",
]);

const LONG_TEXT_COLUMN_HEADERS = new Set([
  "Achievements",
  "Availability Dates",
]);

const CENTERED_COLUMN_HEADERS = new Set([
  "Serial #",
  "Age",
  "Gender",
  "Jersey Number",
  "Non-Playing Member",
  "WhatsApp Consent",
]);

const TEXT_FORMAT_COLUMN_HEADERS = new Set([
  "Mobile",
  "UTR Number",
  "Jersey Number",
  "Global Player ID",
]);

const CURRENCY_COLUMN_HEADERS = new Set([
  "Base Price",
  "Selected Bid Value",
  "Sold Price",
  "Retained Price",
]);

const MIN_COL_WIDTH_PX = 85;
const MAX_STANDARD_COL_WIDTH_PX = 220;
const MAX_LONG_TEXT_COL_WIDTH_PX = 240;
const URL_COL_WIDTH_PX = 190;
const SERIAL_COL_WIDTH_PX = 75;
const HEADER_ROW_HEIGHT_PX = 36;

export function computePlayersSheetColumnWidths(values: string[][]): number[] {
  const headers = values[0] ?? [];
  const colCount = headers.length;
  const widths: number[] = [];

  for (let c = 0; c < colCount; c++) {
    const header = headers[c] ?? "";

    if (header === "Serial #") {
      widths.push(SERIAL_COL_WIDTH_PX);
      continue;
    }

    if (URL_COLUMN_HEADERS.has(header)) {
      widths.push(URL_COL_WIDTH_PX);
      continue;
    }

    let maxLineLen = header.length;
    for (let r = 1; r < values.length; r++) {
      const cell = values[r]?.[c] ?? "";
      if (!cell) continue;
      for (const line of cell.split(/\r?\n/)) {
        if (line.length > maxLineLen) {
          maxLineLen = line.length;
        }
      }
    }

    const isLongText = LONG_TEXT_COLUMN_HEADERS.has(header);
    const maxWidth = isLongText ? MAX_LONG_TEXT_COL_WIDTH_PX : MAX_STANDARD_COL_WIDTH_PX;
    const minWidth = isLongText ? 150 : MIN_COL_WIDTH_PX;
    const cappedChars = Math.min(maxLineLen, isLongText ? 32 : 28);
    const estimatedPx = Math.round(cappedChars * 7.5 + 24);
    widths.push(Math.max(minWidth, Math.min(maxWidth, estimatedPx)));
  }

  return widths;
}

export function buildPlayersSheetFormattingRequests(
  sheetId: number,
  values: string[][],
): Record<string, unknown>[] {
  const headers = values[0] ?? [];
  const colCount = headers.length;
  const rowCount = values.length;
  if (colCount === 0) return [];

  const widths = computePlayersSheetColumnWidths(values);
  const frozenColumnCount = colCount >= 2 ? 2 : 0;

  const requests: Record<string, unknown>[] = [
    {
      updateSheetProperties: {
        properties: {
          sheetId,
          gridProperties: {
            frozenRowCount: 1,
            frozenColumnCount,
          },
        },
        fields: "gridProperties.frozenRowCount,gridProperties.frozenColumnCount",
      },
    },
    {
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: "ROWS",
          startIndex: 0,
          endIndex: 1,
        },
        properties: { pixelSize: HEADER_ROW_HEIGHT_PX },
        fields: "pixelSize",
      },
    },
    {
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: colCount },
        cell: {
          userEnteredFormat: {
            backgroundColor: HEADER_BG,
            textFormat: { bold: true, fontSize: 10, foregroundColor: HEADER_FG },
            horizontalAlignment: "CENTER",
            verticalAlignment: "MIDDLE",
            wrapStrategy: "WRAP",
          },
        },
        fields: "userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment,wrapStrategy)",
      },
    },
  ];

  if (rowCount > 1) {
    requests.push({
      repeatCell: {
        range: { sheetId, startRowIndex: 1, endRowIndex: rowCount, startColumnIndex: 0, endColumnIndex: colCount },
        cell: {
          userEnteredFormat: {
            verticalAlignment: "MIDDLE",
            wrapStrategy: "WRAP",
            horizontalAlignment: "LEFT",
          },
        },
        fields: "userEnteredFormat(verticalAlignment,wrapStrategy,horizontalAlignment)",
      },
    });

    for (let c = 0; c < colCount; c++) {
      const header = headers[c] ?? "";
      const format: Record<string, unknown> = {};
      const formatFields: string[] = [];

      if (URL_COLUMN_HEADERS.has(header)) {
        format.wrapStrategy = "CLIP";
        formatFields.push("wrapStrategy");
      }

      if (CENTERED_COLUMN_HEADERS.has(header)) {
        format.horizontalAlignment = "CENTER";
        formatFields.push("horizontalAlignment");
      } else if (CURRENCY_COLUMN_HEADERS.has(header)) {
        format.horizontalAlignment = "RIGHT";
        format.numberFormat = { type: "NUMBER", pattern: "#,##0" };
        formatFields.push("horizontalAlignment", "numberFormat");
      }

      if (TEXT_FORMAT_COLUMN_HEADERS.has(header)) {
        format.numberFormat = { type: "TEXT" };
        formatFields.push("numberFormat");
      }

      if (formatFields.length > 0) {
        requests.push({
          repeatCell: {
            range: { sheetId, startRowIndex: 1, endRowIndex: rowCount, startColumnIndex: c, endColumnIndex: c + 1 },
            cell: { userEnteredFormat: format },
            fields: `userEnteredFormat(${formatFields.join(",")})`,
          },
        });
      }
    }
  }

  for (let c = 0; c < colCount; c++) {
    requests.push({
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: "COLUMNS",
          startIndex: c,
          endIndex: c + 1,
        },
        properties: { pixelSize: widths[c] },
        fields: "pixelSize",
      },
    });
  }

  if (rowCount > 1) {
    requests.push({
      autoResizeDimensions: {
        dimensions: {
          sheetId,
          dimension: "ROWS",
          startIndex: 1,
          endIndex: rowCount,
        },
      },
    });
  }

  // Clear stale formatting on any trailing columns left over from an earlier sync
  requests.push({
    repeatCell: {
      range: { sheetId, startRowIndex: 0, startColumnIndex: colCount },
      cell: {},
      fields: "userEnteredFormat",
    },
  });

  return requests;
}

async function getPlayersSheetId(accessToken: string, spreadsheetId: string): Promise<number> {
  const res = await fetch(`${SHEETS_API}/${spreadsheetId}?fields=sheets.properties`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const body = await res.json().catch(() => ({})) as {
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    if (res.status === 404) {
      throw new Error("Linked Google Spreadsheet was not found. It may have been deleted from Google Drive.");
    }
    throw new Error(body.error?.message ?? "Failed to read spreadsheet metadata.");
  }
  const playersSheet = body.sheets?.find((s) => s.properties?.title === PLAYERS_TAB);
  return playersSheet?.properties?.sheetId ?? body.sheets?.[0]?.properties?.sheetId ?? 0;
}

async function applyPlayersSheetFormatting(
  accessToken: string,
  spreadsheetId: string,
  sheetId: number,
  values: string[][],
): Promise<void> {
  const requests = buildPlayersSheetFormattingRequests(sheetId, values);
  if (requests.length === 0) return;

  const formatRes = await fetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ requests }),
  });

  if (!formatRes.ok) {
    const errBody = await formatRes.json().catch(() => ({})) as { error?: { message?: string } };
    throw new Error(errBody.error?.message ?? "Failed to format spreadsheet.");
  }
}

async function writePlayersSheetValues(
  accessToken: string,
  spreadsheetId: string,
  values: string[][],
): Promise<void> {
  if (values.length === 0) {
    throw new Error("No data to write.");
  }

  const clearRes = await fetch(`${SHEETS_API}/${spreadsheetId}/values/${PLAYERS_TAB}:clear`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!clearRes.ok) {
    const errBody = await clearRes.json().catch(() => ({})) as { error?: { message?: string } };
    throw new Error(errBody.error?.message ?? "Failed to clear spreadsheet.");
  }

  const colCount = values[0]?.length ?? 0;
  const rowCount = values.length;
  const lastCol = columnIndexToLetter(colCount);

  const valueRes = await fetch(
    `${SHEETS_API}/${spreadsheetId}/values/${PLAYERS_TAB}!A1:${lastCol}${rowCount}?valueInputOption=USER_ENTERED`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ values }),
    },
  );

  if (!valueRes.ok) {
    const errBody = await valueRes.json().catch(() => ({})) as { error?: { message?: string } };
    throw new Error(errBody.error?.message ?? "Failed to write player data to spreadsheet.");
  }
}

export async function createPlayersSpreadsheet(
  accessToken: string,
  title: string,
  values: string[][],
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const createRes = await fetch(SHEETS_API, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: PLAYERS_TAB } }],
    }),
  });

  const created = await createRes.json() as {
    spreadsheetId?: string;
    sheets?: Array<{ properties?: { sheetId?: number } }>;
    error?: { message?: string };
  };

  if (!createRes.ok || !created.spreadsheetId) {
    throw new Error(created.error?.message ?? "Failed to create Google Spreadsheet.");
  }

  const spreadsheetId = created.spreadsheetId;
  const sheetId = created.sheets?.[0]?.properties?.sheetId ?? 0;
  await writePlayersSheetValues(accessToken, spreadsheetId, values);
  await applyPlayersSheetFormatting(accessToken, spreadsheetId, sheetId, values);

  return {
    spreadsheetId,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}`,
  };
}

export async function regeneratePlayersSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  values: string[][],
): Promise<void> {
  const sheetId = await getPlayersSheetId(accessToken, spreadsheetId);
  await writePlayersSheetValues(accessToken, spreadsheetId, values);
  await applyPlayersSheetFormatting(accessToken, spreadsheetId, sheetId, values);
}
