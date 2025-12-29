// supabase/functions/add-object-image
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
}

// Configurazione validazione immagini
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp'
];

const ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB in bytes
const MIN_FILE_SIZE = 1024; // 1KB in bytes

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    if (req.method !== 'POST') {
      return new Response(
        JSON.stringify({ error: 'Metodo non consentito' }),
        {
          status: 405,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: req.headers.get('Authorization')! } },
    });

    // Verifica autenticazione utente
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: 'Non autorizzato' }),
        { 
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Parse multipart/form-data
    const formData = await req.formData();
    const image = formData.get('image') as File;
    const objectId = formData.get('object_id') as string;

    // Validazione parametri obbligatori
    if (!image || !objectId) {
      return new Response(
        JSON.stringify({ error: 'Parametri image e object_id sono obbligatori' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Verifica che object_id sia un UUID valido
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(objectId)) {
      return new Response(
        JSON.stringify({ error: 'ID object non valido' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Verifica che la object esista
    const { data: object, error: objectError } = await supabase
      .from('objects')
      .select('id')
      .eq('id', objectId)
      .single();

    if (objectError || !object) {
      return new Response(
        JSON.stringify({ error: 'object non trovata' }),
        {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Validazione tipo file - controlla sia MIME type che estensione
    const fileExtension = image.name.split('.').pop()?.toLowerCase() || '';
    
    console.log('File ricevuto:', {
      name: image.name,
      type: image.type,
      extension: fileExtension,
      size: image.size,
      allowed_types: ALLOWED_MIME_TYPES,
      allowed_extensions: ALLOWED_EXTENSIONS
    });
    
    // Controlla sia il tipo MIME che l'estensione del file
    const isMimeTypeValid = ALLOWED_MIME_TYPES.includes(image.type);
    const isExtensionValid = ALLOWED_EXTENSIONS.includes(fileExtension);
    
    if (!isMimeTypeValid && !isExtensionValid) {
      console.error('Tipo file rifiutato:', {
        type: image.type,
        extension: fileExtension,
        allowed_types: ALLOWED_MIME_TYPES,
        allowed_extensions: ALLOWED_EXTENSIONS
      });
      return new Response(
        JSON.stringify({ 
          error: 'Tipo di file non supportato. Usa JPEG, PNG o WebP',
          received_type: image.type,
          received_extension: fileExtension,
          allowed_types: ALLOWED_MIME_TYPES,
          allowed_extensions: ALLOWED_EXTENSIONS
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Validazione dimensione file
    if (image.size > MAX_FILE_SIZE) {
      return new Response(
        JSON.stringify({ 
          error: `File troppo grande. Massimo ${MAX_FILE_SIZE / (1024 * 1024)}MB`,
          max_size_mb: MAX_FILE_SIZE / (1024 * 1024)
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    if (image.size < MIN_FILE_SIZE) {
      return new Response(
        JSON.stringify({ 
          error: `File troppo piccolo. Minimo ${MIN_FILE_SIZE / 1024}KB`,
          min_size_kb: MIN_FILE_SIZE / 1024
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Genera nome file univoco usando l'estensione già validata
    const timestamp = Date.now();
    const fileName = `${objectId}/${user.id}_${timestamp}.${fileExtension || 'jpg'}`;

    // Converte file in ArrayBuffer per upload
    const fileBuffer = await image.arrayBuffer();

    // Upload file su Supabase Storage
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from('object_image')
      .upload(fileName, fileBuffer, {
        contentType: image.type,
        upsert: false
      });

    if (uploadError) {
      return new Response(
        JSON.stringify({ 
          error: 'Errore durante upload immagine',
          details: uploadError.message
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Ottieni URL firmato dell'immagine (valido per 1 anno)
    const { data: urlData, error: urlError } = await supabase.storage
      .from('object_image')
      .createSignedUrl(fileName, 31536000); // 1 anno in secondi

    if (urlError) {
      // Se fallisce la generazione URL, elimina il file caricato
      await supabase.storage
        .from('object_image')
        .remove([fileName]);

      return new Response(
        JSON.stringify({ 
          error: 'Errore nella generazione URL immagine',
          details: urlError.message
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Salva record nella tabella object_images
    const { data: imageRecord, error: dbError } = await supabase
      .from('object_images')
      .insert({
        object_id: objectId,
        user_id: user.id,
        image_url: urlData.signedUrl,
        file_name: fileName,
        file_size: image.size,
        mime_type: image.type
      })
      .select()
      .single();

    if (dbError) {
      // Se fallisce il salvataggio in DB, elimina il file caricato
      await supabase.storage
        .from('object_image')
        .remove([fileName]);

      return new Response(
        JSON.stringify({ 
          error: 'Errore nel salvataggio dei dati immagine',
          details: dbError.message
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    return new Response(
      JSON.stringify({ 
        message: 'Immagine caricata con successo',
        image: imageRecord,
        signed_url: urlData.signedUrl
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );

  } catch (error) {
    console.error('Errore in add-object-image:', error);
    return new Response(
      JSON.stringify({ error: 'Errore interno del server' }),
      { 
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});