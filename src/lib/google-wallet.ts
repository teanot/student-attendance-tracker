import { importPKCS8, SignJWT } from 'jose';
import type { AttendanceToken } from './types';

export interface GoogleWalletResult {
  configured: boolean;
  saveUrl?: string;
  reason?: string;
}

/**
 * Generates a signed "Save to Google Wallet" URL for a student's attendance pass.
 * Requires GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_CLIENT_EMAIL, and GOOGLE_WALLET_PRIVATE_KEY.
 */
export async function createGoogleWalletSaveUrl(
  token: AttendanceToken,
  lectureTitle: string
): Promise<GoogleWalletResult> {
  const issuerId = process.env.GOOGLE_WALLET_ISSUER_ID?.trim();
  const classSuffix = process.env.GOOGLE_WALLET_CLASS_ID?.trim() || 'attendance_pass_v1';
  const clientEmail = process.env.GOOGLE_WALLET_CLIENT_EMAIL?.trim();
  const rawPrivateKey = process.env.GOOGLE_WALLET_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();

  if (!issuerId || !clientEmail || !rawPrivateKey) {
    return {
      configured: false,
      reason:
        'Google Wallet API credentials are not configured. Set GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_CLIENT_EMAIL, and GOOGLE_WALLET_PRIVATE_KEY in .env.',
    };
  }

  try {
    const privateKey = await importPKCS8(rawPrivateKey, 'RS256');
    const classId = `${issuerId}.${classSuffix}`;
    const objectId = `${issuerId}.${token.token_id}`;

    const genericObject = {
      id: objectId,
      classId,
      genericType: 'GENERIC_TYPE_UNSPECIFIED',
      hexBackgroundColor: '#0f172a',
      logo: {
        sourceUri: {
          uri: 'https://developers.google.com/static/wallet/images/wallet-logo.png',
        },
      },
      cardTitle: {
        defaultValue: { language: 'en-US', value: 'Lab Attendance Pass' },
      },
      subheader: {
        defaultValue: { language: 'en-US', value: token.lecture_id },
      },
      header: {
        defaultValue: {
          language: 'en-US',
          value: token.student_name || token.student_email,
        },
      },
      textModulesData: [
        { id: 'lecture', header: 'Lecture', body: lectureTitle },
        { id: 'lab_date', header: 'Valid Lab Date', body: token.valid_for_lab_date },
        { id: 'status', header: 'Status', body: token.status },
      ],
      barcode: {
        type: 'QR_CODE',
        value: token.token_id,
        alternateText: token.token_id,
      },
    };

    const jwt = await new SignJWT({
      iss: clientEmail,
      aud: 'google',
      typ: 'savetowallet',
      origins: [],
      payload: {
        genericObjects: [genericObject],
      },
    })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuedAt()
      .sign(privateKey);

    return {
      configured: true,
      saveUrl: `https://pay.google.com/gp/v/save/${jwt}`,
    };
  } catch (err) {
    return {
      configured: false,
      reason: err instanceof Error ? err.message : 'Failed to sign Google Wallet JWT',
    };
  }
}
