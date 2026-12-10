import net from "node:net";

export type SendOtpMailInput = {
  to: string;
  code: string;
  campusName: string;
};

/**
 * Minimal SMTP client over raw TCP for local Mailpit (localhost:1025) so zero email addresses
 * are ever persisted and local dev requires zero external SaaS keys.
 */
async function sendViaSmtp(
  host: string,
  port: number,
  from: string,
  to: string,
  subject: string,
  text: string,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    const lines = [
      `HELO localhost`,
      `MAIL FROM:<${from}>`,
      `RCPT TO:<${to}>`,
      `DATA`,
      `From: BBHub <${from}>\r\nTo: <${to}>\r\nSubject: ${subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${text}\r\n.`,
      `QUIT`,
    ];
    let step = 0;
    let buffer = "";

    socket.setTimeout(3000);
    socket.on("timeout", () => {
      socket.destroy();
      reject(new Error("SMTP timeout"));
    });
    socket.on("error", reject);
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      if (!buffer.includes("\n")) return;
      buffer = "";
      if (step < lines.length) {
        socket.write(`${lines[step]}\r\n`);
        step += 1;
      } else {
        socket.end();
        resolve();
      }
    });
  });
}

export async function sendOtpEmail(input: SendOtpMailInput): Promise<{ deliveredVia: string }> {
  const subject = `${input.code} is your BBHub verification code (${input.campusName})`;
  const text = [
    `Your BBHub verification code for ${input.campusName} is: ${input.code}`,
    "",
    "This code expires in 10 minutes. Your email address is stored only in encrypted form and is never shown publicly.",
  ].join("\n");

  const resendKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM ?? "no-reply@bbhub.app";

  if (resendKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [input.to], subject, text }),
    });
    if (!res.ok) {
      throw new Error(`Resend failed with status ${res.status}`);
    }
    return { deliveredVia: "resend" };
  }

  const smtpHost = process.env.SMTP_HOST ?? "localhost";
  const smtpPort = Number(process.env.SMTP_PORT ?? "1025");

  try {
    await sendViaSmtp(smtpHost, smtpPort, "no-reply@bbhub.app", input.to, subject, text);
    return { deliveredVia: "smtp" };
  } catch {
    // Fallback to console in environments where Mailpit isn't running (e.g. isolated unit tests)
    console.info(`[mail:dev] OTP for ${input.campusName}: ${input.code}`);
    return { deliveredVia: "console" };
  }
}
