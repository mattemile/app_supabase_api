import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.52.1'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const authHeader = req.headers.get('Authorization')!
    const token = authHeader.replace('Bearer ', '')

    const { data: authUser, error: authError } = await supabaseClient.auth.getUser(token)
    if (authError || !authUser?.user?.id) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { 
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    const { object_id, is_favorite } = await req.json()

    if (!object_id || typeof object_id !== 'string') {
      return new Response(
        JSON.stringify({ error: 'object_id is required and must be a string' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    if (typeof is_favorite !== 'boolean') {
      return new Response(
        JSON.stringify({ error: 'is_favorite is required and must be a boolean' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    if (!uuidRegex.test(object_id)) {
      return new Response(
        JSON.stringify({ error: 'Invalid object_id format' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    const user_id = authUser.user.id

    // Verifica che la fontanella esista
    const { data: object, error: objectError } = await supabaseClient
      .from('objects')
      .select('id')
      .eq('id', object_id)
      .single()

    if (objectError || !object) {
      return new Response(
        JSON.stringify({ error: 'object not found' }),
        { 
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    let success = false

    if (is_favorite) {
      const { error: insertError } = await supabaseClient
        .from('object_favorites')
        .insert({
          user_id,
          object_id,
          created_at: new Date().toISOString()
        })

      if (insertError) {
        if (insertError.code === '23505') {
          success = true
        } else {
          console.error('Insert error:', insertError)
          return new Response(
            JSON.stringify({ 
              error: 'Failed to add object to favorites',
              details: insertError.message,
              code: insertError.code 
            }),
            { 
              status: 500,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            }
          )
        }
      } else {
        success = true
      }
    } else {
      const { error: deleteError } = await supabaseClient
        .from('object_favorites')
        .delete()
        .eq('object_id', object_id)
        .eq('user_id', user_id)

      if (deleteError) {
        return new Response(
          JSON.stringify({ error: 'Failed to remove object from favorites' }),
          { 
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          }
        )
      } else {
        success = true
      }
    }

    const { data: favoriteobjects, error: fetchError } = await supabaseClient
      .from('object_favorites')
      .select(`
        object_id,
        objects (
          id,
          name,
          lat,
          lng,
          description,
          approved,
          created_at
        )
      `)
      .eq('user_id', user_id)
      .order('created_at', { ascending: false })

    if (fetchError) {
      return new Response(
        JSON.stringify({ error: 'Failed to fetch favorite objects' }),
        { 
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    const favoriteobjectsList = favoriteobjects.map(favorite => favorite.objects).filter(Boolean)

    return new Response(
      JSON.stringify({
        success,
        favorites: favoriteobjectsList
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )
  }
})