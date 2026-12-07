import { type NextFunction, type Request, type Response, Router } from "express"
import { getParam, handleRouteError } from "../../lib/route-helpers.js"
import { requireAuth } from "../../middleware/require-auth.js"
import {
  claimSkillTrackCertificate,
  claimSkillTrackCertificateSchema,
  getContestCertificatesWorkspace,
  getEventCertificatesWorkspace,
  issueContestCertificates,
  issueContestCertificatesSchema,
  issueEventCertificates,
  issueEventCertificatesSchema,
  issueSkillTrackCertificates,
  issueSkillTrackCertificatesSchema,
  issueStandaloneCertificates,
  issueStandaloneCertificatesSchema,
  listMyCertificates,
  revokeCertificate,
  revokeCertificateSchema,
  verifyPublicCertificate,
} from "./certificates.service.js"

export const certificatesRouter = Router()

certificatesRouter.get(
  "/verify/:certCode",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(await verifyPublicCertificate(getParam(req, "certCode")))
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

certificatesRouter.use(requireAuth)

certificatesRouter.get(
  "/mine",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(await listMyCertificates(req.authUser!))
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

certificatesRouter.get(
  "/event/:eventId",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(
        await getEventCertificatesWorkspace({
          actor: req.authUser!,
          eventId: getParam(req, "eventId"),
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

certificatesRouter.post(
  "/event/:eventId/issue",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = issueEventCertificatesSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ??
          "Invalid event certificate issuance payload.",
      })
      return
    }
    try {
      res.status(201).json(
        await issueEventCertificates({
          actor: req.authUser!,
          eventId: getParam(req, "eventId"),
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

certificatesRouter.get(
  "/contest/:contestId",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(
        await getContestCertificatesWorkspace({
          actor: req.authUser!,
          contestId: getParam(req, "contestId"),
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

certificatesRouter.post(
  "/contest/:contestId/issue",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = issueContestCertificatesSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ??
          "Invalid contest certificate issuance payload.",
      })
      return
    }
    try {
      res.status(201).json(
        await issueContestCertificates({
          actor: req.authUser!,
          contestId: getParam(req, "contestId"),
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

certificatesRouter.post(
  "/issue",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = issueStandaloneCertificatesSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ??
          "Invalid standalone certificate issuance payload.",
      })
      return
    }
    try {
      res.status(201).json(
        await issueStandaloneCertificates({
          actor: req.authUser!,
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

certificatesRouter.post(
  "/skill-track/claim",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = claimSkillTrackCertificateSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid Skill Track claim payload.",
      })
      return
    }
    try {
      res.status(201).json(
        await claimSkillTrackCertificate({
          actor: req.authUser!,
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

certificatesRouter.post(
  "/skill-track/issue",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = issueSkillTrackCertificatesSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ??
          "Invalid Skill Track batch issuance payload.",
      })
      return
    }
    try {
      res.status(201).json(
        await issueSkillTrackCertificates({
          actor: req.authUser!,
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

certificatesRouter.post(
  "/:id/revoke",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = revokeCertificateSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid revocation payload.",
      })
      return
    }
    try {
      res.json(
        await revokeCertificate({
          actor: req.authUser!,
          certificateId: getParam(req, "id"),
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
