// supabase/functions/get-object-image
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const supabase = createClient(supabaseUrl, supabaseKey);

    // Estrae object ID dalla query parameter
    const url = new URL(req.url);
    const objectId = url.searchParams.get("object_id");

    if (!objectId) {
      return new Response(
        JSON.stringify({ error: "ID object mancante" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Verifica che l'ID sia un UUID valido
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(objectId)) {
      return new Response(
        JSON.stringify({ error: "ID object non valido" }),
        { 
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Verifica che la object esista
    const { data: object, error: objectError } = await supabase
      .from("objects")
      .select("id")
      .eq("id", objectId)
      .single();

    if (objectError || !object) {
      return new Response(
        JSON.stringify({ error: "object non trovata" }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Recupera tutte le immagini associate alla object con informazioni utente
    const { data: images, error: imagesError } = await supabase
      .from("object_images")
      .select(`
        id,
        image_url,
        file_name,
        file_size,
        mime_type,
        uploaded_at,
        user_id,
        users(username)
      `)
      .eq("object_id", objectId)
      .order("uploaded_at", { ascending: false });

    if (imagesError) {
      throw imagesError;
    }

    // Genera URL firmati freschi per tutte le immagini
    const formattedImages = await Promise.all(images.map(async (image) => {
      // Genera nuovo URL firmato (valido per 24 ore)
      const { data: urlData } = await supabase.storage
        .from('object_image')
        .createSignedUrl(image.file_name, 86400); // 24 ore

      return {
        id: image.id,
        image_url: urlData?.signedUrl || image.image_url, // fallback al vecchio URL se fallisce
        file_name: image.file_name,
        file_size: image.file_size,
        file_size_mb: Math.round((image.file_size / (1024 * 1024)) * 100) / 100,
        mime_type: image.mime_type,
        uploaded_at: image.uploaded_at,
        user_id: image.user_id,
        uploaded_by: image.users?.username || "Utente sconosciuto"
      };
    }));

    return new Response(
      JSON.stringify({
        object_id: objectId,
        total_images: formattedImages.length,
        images: formattedImages
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );

  } catch (error) {
    console.error("Errore in get-object-image:", error);
    return new Response(
      JSON.stringify({ error: "Errore interno del server", details: error.message }),
      { 
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      }
    );
  }
});