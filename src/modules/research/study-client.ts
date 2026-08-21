import { readCredential } from '@/core/credentials/service'
import { buildStudyPrompt, parseStudy, STUDY_SCHEMA, type ProductStudy, type StudyInput } from './domain/study'

/**
 * Llama al modelo para estudiar un producto.
 *
 * Usa la MISMA llave de Gemini que el Estudio Creativo. Pedir una segunda llave
 * de la misma cuenta para el mismo proveedor sería burocracia: la credencial es
 * una fila por organización y proveedor, y aquí sólo se lee.
 *
 * El modelo por defecto es un `flash`, no el `pro`: esto es descarte rápido, y
 * la diferencia de juicio entre niveles no compensa esperar cinco veces más
 * cuando lo que quieres es tirar quince productos en una tarde.
 */

const API = 'https://generativelanguage.googleapis.com/v1beta'
const DEFAULT_MODEL = 'gemini-3.7-flash'

export class StudyError extends Error {
  constructor(
    message: string,
    /** Qué hacer al respecto. Va a la pantalla tal cual. */
    public readonly fix?: string,
  ) {
    super(message)
    this.name = 'StudyError'
  }
}

export async function studyProduct(
  orgId: string,
  input: StudyInput,
  photo?: { data: Buffer; mimeType: string },
): Promise<ProductStudy> {
  const creds = await readCredential(orgId, 'gemini')
  if (!creds?.apiKey) {
    throw new StudyError(
      'No hay ninguna llave de Google Gemini cargada.',
      'Cárgala en Configuración → Conexiones. Es la misma que usa el Estudio Creativo.',
    )
  }

  const model = creds.studyModel || DEFAULT_MODEL
  const parts: Record<string, unknown>[] = [{ text: buildStudyPrompt(input) }]
  if (photo) {
    parts.push({ inlineData: { mimeType: photo.mimeType, data: photo.data.toString('base64') } })
  }

  const response = await fetch(`${API}/models/${model}:generateContent?key=${creds.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        // JSON impuesto por esquema: sin esto el modelo devuelve prosa con un
        // bloque de código dentro y hay que rescatarlo con expresiones
        // regulares, que falla el día que cambia el formato.
        responseMimeType: 'application/json',
        responseSchema: STUDY_SCHEMA,
        temperature: 0.4,
      },
    }),
    signal: AbortSignal.timeout(90_000),
  })

  if (!response.ok) {
    const body = await response.text()
    if (response.status === 429) {
      throw new StudyError(
        'Google rechazó la petición por límite o falta de crédito.',
        'Revisa el saldo del proyecto en ai.studio.',
      )
    }
    if (response.status === 404) {
      throw new StudyError(
        `El modelo "${model}" no existe o tu llave no lo ve.`,
        'Cambia el id en Configuración → Conexiones → Gemini, campo «Modelo para estudios».',
      )
    }
    throw new StudyError(`Google respondió ${response.status}: ${body.slice(0, 200)}`)
  }

  const json = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[]
  }
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  if (!text.trim()) throw new StudyError('El modelo no devolvió nada.')

  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new StudyError('El modelo devolvió algo que no es JSON válido.')
  }

  const study = parseStudy(raw)
  if (!study) throw new StudyError('El modelo devolvió un estudio incompleto.')

  return { ...study, modelo: model }
}
