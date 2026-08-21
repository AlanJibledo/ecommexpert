import { z } from 'zod'
import type { ModuleManifest } from '@/core/registry/types'
import { verifyGemini } from './providers/gemini-image'
import { verifyOpenAi } from './providers/openai-image'
import { verifySeedance } from './providers/seedance-video'
import { generateImageJob, type GenerateImagePayload } from './jobs/generate-image'
import { pollVideoJob, startVideoJob, type PollVideoPayload, type StartVideoPayload } from './jobs/generate-video'

/**
 * Estudio Creativo — el módulo que convierte la foto del proveedor en anuncios.
 *
 * Declara tres credenciales opcionales entre sí: basta una de imagen para
 * trabajar. `required: false` en todas porque el modo simulado permite usar el
 * módulo completo sin ninguna llave cargada.
 */
export const creativeModule: ModuleManifest = {
  id: 'creative',
  label: 'Estudio Creativo',
  description:
    'Convierte la foto real del producto en imágenes y videos listos para Meta, en los tres formatos.',
  department: 'MARKETING',

  nav: [
    { path: 'creative', label: 'Estudio Creativo', icon: 'Sparkle', order: 10, requires: 'creative.view' },
    { path: 'creative/assets', label: 'Biblioteca', icon: 'ImagesSquare', order: 11, requires: 'creative.view' },
  ],

  permissions: [
    {
      key: 'creative.view',
      label: 'Ver el estudio y la biblioteca',
      description: 'Acceso de lectura a briefs, generaciones y assets.',
      defaultRoles: ['ADMIN', 'MEDIA_BUYER', 'ANALYST', 'VIEWER'],
    },
    {
      key: 'creative.generate',
      label: 'Generar creativos',
      description: 'Encolar generaciones de imagen y video. Consume presupuesto real.',
      defaultRoles: ['ADMIN', 'MEDIA_BUYER'],
    },
    {
      key: 'creative.delete',
      label: 'Borrar assets',
      description: 'Eliminar creativos de la biblioteca.',
      defaultRoles: ['ADMIN'],
    },
    {
      key: 'creative.costs',
      label: 'Ver el costo de generación',
      description: 'Cuánto costó cada creativo y cuánto va gastado hoy.',
      defaultRoles: ['ADMIN'],
      financial: true,
    },
  ],

  credentials: [
    {
      key: 'openai',
      label: 'OpenAI',
      description: 'Genera las imágenes. Conserva el producto de la foto de referencia.',
      docsUrl: 'https://platform.openai.com/api-keys',
      required: false,
      fields: [
        {
          name: 'apiKey',
          label: 'API key',
          type: 'secret',
          placeholder: 'sk-...',
          schema: z.string().min(20, 'Se ve demasiado corta').startsWith('sk-', 'Debe empezar con "sk-"'),
        },
        {
          name: 'imageModel',
          label: 'Modelo de imagen',
          type: 'text',
          placeholder: 'gpt-image-1',
          help: 'Déjalo vacío para usar gpt-image-1.',
          schema: z.string().optional().default('') as unknown as z.ZodType<string>,
        },
      ],
      verify: verifyOpenAi,
    },
    {
      key: 'gemini',
      label: 'Google Gemini · Nano Banana Pro',
      description:
        'Conserva bien el producto entre variantes y —en el nivel Pro— escribe texto sin faltas dentro de la imagen, que es lo que decide si un creativo con precio sirve o se tira.',
      docsUrl: 'https://aistudio.google.com/apikey',
      required: false,
      fields: [
        {
          name: 'apiKey',
          label: 'API key',
          type: 'secret',
          placeholder: 'AIza...',
          schema: z.string().min(20, 'Se ve demasiado corta'),
        },
        {
          name: 'imageModel',
          label: 'Modelo de imagen',
          type: 'text',
          placeholder: 'gemini-3-pro-image',
          help: 'Déjalo vacío para usar gemini-3-pro-image, el que escribe texto sin faltas. Los niveles flash cuestan menos pero inventan letras: sólo valen para piezas sin texto.',
          schema: z.string().optional().default('') as unknown as z.ZodType<string>,
        },
        {
          name: 'studyModel',
          label: 'Modelo para estudios de producto',
          type: 'text',
          placeholder: 'gemini-3.7-flash',
          help: 'El que analiza productos en Investigación. Un nivel flash basta y es cinco veces más rápido: ahí lo que quieres es descartar deprisa, no una prosa preciosa.',
          schema: z.string().optional().default('') as unknown as z.ZodType<string>,
        },
      ],
      verify: verifyGemini,
    },
    {
      key: 'seedance',
      label: 'Seedance · video',
      description:
        'Genera los videos a partir de una imagen. Se consume por una pasarela (fal.ai o similar).',
      docsUrl: 'https://fal.ai/dashboard/keys',
      required: false,
      fields: [
        {
          name: 'apiKey',
          label: 'API key de la pasarela',
          type: 'secret',
          schema: z.string().min(10, 'Se ve demasiado corta'),
        },
        {
          name: 'endpoint',
          label: 'Endpoint del modelo',
          type: 'text',
          placeholder: 'https://queue.fal.run/fal-ai/bytedance/seedance/v1/pro/image-to-video',
          help: 'Cámbialo si tu pasarela expone otra ruta.',
          schema: z.string().optional().default('') as unknown as z.ZodType<string>,
        },
        {
          name: 'costPerSecondCents',
          label: 'Costo por segundo (centavos USD)',
          type: 'text',
          placeholder: '12',
          help: 'Sólo se usa para el tope de gasto. Ajústalo a lo que te cobra tu pasarela.',
          schema: z.string().optional().default('') as unknown as z.ZodType<string>,
        },
      ],
      verify: verifySeedance,
    },
  ],

  settings: [
    {
      key: 'creative.defaultImageProvider',
      label: 'Proveedor de imagen preferido',
      type: 'enum',
      options: [
        { value: 'openai', label: 'OpenAI' },
        { value: 'gemini', label: 'Gemini (Nano Banana)' },
      ],
      default: 'openai',
      editableBy: ['OWNER', 'ADMIN'],
    },
    {
      key: 'creative.defaultStyle',
      label: 'Estilo por defecto',
      type: 'enum',
      options: [
        { value: 'studio', label: 'Estudio limpio' },
        { value: 'lifestyle', label: 'En uso, escena real' },
        { value: 'ugc', label: 'UGC casero' },
      ],
      default: 'lifestyle',
    },
    {
      key: 'creative.videoDurationSeconds',
      label: 'Duración de video (segundos)',
      type: 'number',
      default: 5,
      description: 'Más segundos, más costo. Cinco suele bastar para un hook de Reels.',
    },
  ],

  jobs: [
    {
      type: 'creative.generate.image',
      label: 'Generar juego de imágenes',
      maxAttempts: 3,
      timeoutMs: 180_000,
      handler: (payload) => generateImageJob(payload as GenerateImagePayload),
    },
    {
      type: 'creative.generate.video.start',
      label: 'Encolar video en el proveedor',
      maxAttempts: 3,
      timeoutMs: 60_000,
      handler: (payload) => startVideoJob(payload as StartVideoPayload),
    },
    {
      type: 'creative.generate.video.poll',
      label: 'Consultar video en proceso',
      // Muchos intentos a propósito: un video puede tardar varios minutos y
      // cada consulta es barata.
      maxAttempts: 40,
      timeoutMs: 60_000,
      handler: (payload) => pollVideoJob(payload as PollVideoPayload),
    },
  ],
}
