// supabase/functions/update-object/index.ts
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js'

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
    // Recupera la chiave e l'URL del progetto
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: req.headers.get('Authorization')! } }
    })

    // Recupera l'utente autenticato
    const { data: { user }, error: userError } = await supabase.auth.getUser()

    if (userError || !user) {
      return new Response(JSON.stringify(false), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const body = await req.json()
    const { object_id, name, description, address, lat, lng, type_object } = body

    // Validazione object_id obbligatorio
    if (!object_id) {
      return new Response(JSON.stringify(false), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Validazione formato UUID
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!uuidRegex.test(object_id)) {
      return new Response(JSON.stringify(false), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Validazione type_object se fornito
    if (type_object !== undefined && type_object !== null) {
      if (!uuidRegex.test(type_object)) {
        return new Response(JSON.stringify(false), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Verifica che il type_object esista nella tabella object_type
      const { data: objectType, error: typeError } = await supabase
        .from('object_type')
        .select('id')
        .eq('id', type_object)
        .single()

      if (typeError || !objectType) {
        return new Response(JSON.stringify(false), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
    }

    // Verifica che la object esista e appartenga all'utente
    const { data: existingobject, error: fetchError } = await supabase
      .from('objects')
      .select('id, user_id')
      .eq('id', object_id)
      .single()

    if (fetchError || !existingobject) {
      return new Response(JSON.stringify(false), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Verifica che l'utente sia il proprietario della object
    if (existingobject.user_id !== user.id) {
      return new Response(JSON.stringify(false), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Prepara i campi da aggiornare (solo quelli forniti)
    const updateData: any = {}

    if (name !== undefined) updateData.name = name
    if (description !== undefined) updateData.description = description
    if (address !== undefined) updateData.address = address
    if (lat !== undefined) updateData.lat = lat
    if (lng !== undefined) updateData.lng = lng
    if (type_object !== undefined) updateData.type_object = type_object

    // Se non ci sono campi da aggiornare
    if (Object.keys(updateData).length === 0) {
      return new Response(JSON.stringify(false), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Esegui l'aggiornamento
    const { error: updateError } = await supabase
      .from('objects')
      .update(updateData)
      .eq('id', object_id)
      .eq('user_id', user.id)

    if (updateError) {
      console.error('Errore aggiornamento object:', updateError)
      return new Response(JSON.stringify(false), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    return new Response(JSON.stringify(true), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })

  } catch (error) {
    console.error('Errore generale:', error)
    return new Response(JSON.stringify(false), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})
