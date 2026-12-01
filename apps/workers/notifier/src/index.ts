export type NotificationJob =
  | { kind: "otp"; to: string; code: string; campusName: string }
  | { kind: "drop_alert"; campusId: string; campusName: string; question: string };

export type NotifierEnv = {
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
};

export async function dispatchNotification(job: NotificationJob, env: NotifierEnv): Promise<void> {
  if (job.kind === "otp") {
    if (!env.RESEND_API_KEY) {
      console.info(`[worker-notifier] OTP for ${job.campusName}: ${job.code}`);
      return;
    }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.MAIL_FROM ?? "BBHub <no-reply@bbhub.app>",
        to: [job.to],
        subject: `${job.code} is your BBHub verification code (${job.campusName})`,
        text: `Your BBHub code for ${job.campusName} is ${job.code}. Valid for 10 minutes.`,
      }),
    });

    if (!res.ok) {
      throw new Error(`Resend error ${res.status}`);
    }
    return;
  }

  console.info(`[worker-notifier] Drop alert for ${job.campusName}: ${job.question}`);
}

export default {
  async queue(batch: MessageBatch<NotificationJob>, env: NotifierEnv) {
    for (const msg of batch.messages) {
      try {
        await dispatchNotification(msg.body, env);
        msg.ack();
      } catch (err) {
        console.error("[worker-notifier] delivery error", err);
        msg.retry();
      }
    }
  },
};
