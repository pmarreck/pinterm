module Game exposing (Audio(..), Failure(..), Flags, Mode(..), Model, Msg(..), Phase(..), Reply(..), Route, Settings, demoInput, flagsDecoder, initial, parseSeed, replyDecoder, tables)

import Http
import Json.Decode as D exposing (Decoder)
import Set exposing (Set)
import Time
import Touch exposing (Action(..))


type Mode
    = Guide
    | Full
    | Demo


type Phase
    = Loading
    | Restarting
    | Waiting
    | Playing
    | Paused
    | Finished
    | Failed Failure


type Failure
    = Protocol D.Error
    | Engine String
    | InvalidRoute


type Audio
    = Silent
    | Enabling
    | Audible
    | Unavailable


type alias Settings =
    { seed : Int, table : Int }


type alias Route =
    { seed : Maybe String, table : Maybe String }


type alias Flags =
    { mode : Mode, route : Route, nonce : Int, diagnostic : Bool, build : String, size : ( Float, Float ), alt : String }


type alias Model =
    { flags : Flags
    , settings : Settings
    , draft : String
    , phase : Phase
    , sound : Audio
    , audioId : Int
    , request : Int
    , held : Set String
    , pending : List Action
    , touch : Touch.Model
    , counts : { start : Int, move : Int, end : Int, cancel : Int }
    , lastEvent : String
    , served : String
    , frame : Int
    , elapsed : Float
    , previous : Maybe Int
    }


type Reply
    = Ready
    | Fault String
    | Quit
    | Sound Int Bool
    | Log String
    | Nudge
    | Fingers String (List Touch.Point)
    | LostFocus
    | History Route


type Msg
    = Received D.Value
    | BuildId (Result Http.Error String)
    | Resize Int Int
    | Clock Time.Posix
    | Begin
    | Key Bool String
    | ClickKey String
    | Leave
    | Pause
    | Toggle
    | Reset
    | Table Int
    | Draft String
    | Apply


tables : List String
tables =
    [ "Neon Classic", "Orbital", "Iron Horse", "Graveyard", "Clockwork" ]


parseSeed : String -> Maybe Int
parseSeed raw =
    if String.length raw <= 16 && String.all Char.isDigit raw then
        String.toInt raw
            |> Maybe.andThen
                (\n ->
                    if n <= 9007199254740991 then
                        Just n

                    else
                        Nothing
                )

    else
        Nothing


initial : Flags -> Model
initial flags =
    let
        draft : String
        draft =
            Maybe.withDefault (String.fromInt flags.nonce) flags.route.seed

        settings : Maybe Settings
        settings =
            Maybe.map2 Settings
                (parseSeed draft)
                (String.toInt (Maybe.withDefault "0" flags.route.table)
                    |> Maybe.andThen
                        (\n ->
                            if n >= 0 && n < List.length tables then
                                Just n

                            else
                                Nothing
                        )
                )
    in
    { flags = flags
    , settings = Maybe.withDefault (Settings flags.nonce 0) settings
    , draft = draft
    , phase =
        if settings == Nothing then
            Failed InvalidRoute

        else
            Loading
    , sound = Silent
    , audioId = 0
    , request = 1
    , held = Set.empty
    , pending = []
    , touch = Touch.empty
    , counts = { start = 0, move = 0, end = 0, cancel = 0 }
    , lastEvent = "-"
    , served = "pending"
    , frame = 0
    , elapsed = 0
    , previous = Nothing
    }


routeDecoder : Decoder Route
routeDecoder =
    D.map2 Route (D.field "seed" (D.nullable D.string)) (D.field "table" (D.nullable D.string))


flagsDecoder : Decoder Flags
flagsDecoder =
    D.map7 Flags
        (D.field "mode" D.string
            |> D.andThen
                (\tag ->
                    case tag of
                        "game" ->
                            D.succeed Full

                        "demo" ->
                            D.succeed Demo

                        "guide" ->
                            D.succeed Guide

                        _ ->
                            D.fail "Unknown page"
                )
        )
        routeDecoder
        (D.field "nonce" D.int)
        (D.field "diagnostic" D.bool)
        (D.field "build" D.string)
        (D.map2 Tuple.pair (D.field "width" D.float) (D.field "height" D.float))
        (D.field "alt" D.string)


replyDecoder : Decoder ( Int, Reply )
replyDecoder =
    D.map2 Tuple.pair
        (D.field "id" D.int)
        (D.field "kind" D.string |> D.andThen reply)


reply : String -> Decoder Reply
reply tag =
    case tag of
        "ready" ->
            D.succeed Ready

        "error" ->
            D.map Fault (D.field "reason" D.string)

        "quit" ->
            D.succeed Quit

        "audio" ->
            D.map2 Sound (D.field "token" D.int) (D.field "enabled" D.bool)

        "log" ->
            D.map Log (D.field "line" D.string)

        "nudge" ->
            D.succeed Nudge

        "blur" ->
            D.succeed LostFocus

        "history" ->
            D.map History routeDecoder

        "touch" ->
            D.map2 Fingers
                (D.field "phase" D.string
                    |> D.andThen
                        (\phase ->
                            if List.member phase [ "start", "move", "end", "cancel" ] then
                                D.succeed phase

                            else
                                D.fail "Bad touch phase"
                        )
                )
                (D.field "points" (D.list (D.map3 Touch.Point (D.field "id" D.int) (D.field "x" D.float) (D.field "y" D.float))))

        _ ->
            D.fail ("Unexpected engine event " ++ tag)


demoInput : Int -> List Action
demoInput frame =
    if frame == 5 || modBy 600 frame == 40 then
        [ Down " " ]

    else if modBy 600 frame == 100 then
        [ Up " " ]

    else if frame <= 140 then
        []

    else if modBy 23 frame == 0 then
        [ Down "z" ]

    else if modBy 23 frame == 8 then
        [ Up "z" ]

    else if modBy 29 frame == 0 then
        [ Down "/" ]

    else if modBy 29 frame == 9 then
        [ Up "/" ]

    else
        []
