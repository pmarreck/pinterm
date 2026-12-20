port module Main exposing (Page, main)

import Browser
import Browser.Events
import Cabinet
import Game exposing (Audio(..), Failure(..), Mode(..), Model, Msg(..), Phase(..), Reply(..), Settings)
import Html exposing (Html, a, h1, p, text)
import Html.Attributes exposing (href)
import Http
import Json.Decode as D
import Json.Encode as E
import Set
import Time
import Touch exposing (Action(..))


port effect : E.Value -> Cmd msg


port device : (D.Value -> msg) -> Sub msg


type Page
    = Pinball Model
    | Notices (List Notice)
    | BadPage D.Error


type alias Notice =
    { title : String, file : String, body : String }


main : Program D.Value Page Msg
main =
    Browser.element { init = init, update = update, subscriptions = subscriptions, view = view }


init : D.Value -> ( Page, Cmd Msg )
init flags =
    case D.decodeValue (D.field "mode" D.string) flags of
        Ok "licenses" ->
            case D.decodeValue (D.field "notices" (D.list (D.map3 Notice (D.field "title" D.string) (D.field "file" D.string) (D.field "body" D.string)))) flags of
                Ok entries ->
                    ( Notices entries, Cmd.none )

                Err err ->
                    ( BadPage err, Cmd.none )

        _ ->
            case D.decodeValue Game.flagsDecoder flags of
                Err err ->
                    ( BadPage err, Cmd.none )

                Ok options ->
                    let
                        game : Model
                        game =
                            Game.initial options
                    in
                    ( Pinball game
                    , Cmd.batch
                        [ load "keep" game
                        , if options.diagnostic then
                            Http.get { url = "./build-id.txt?check=" ++ String.fromInt options.nonce, expect = Http.expectString BuildId }

                          else
                            Cmd.none
                        ]
                    )


view : Page -> Html Msg
view page =
    case page of
        BadPage err ->
            p [] [ text ("Could not open pinterm. " ++ D.errorToString err) ]

        Pinball game ->
            Cabinet.view game

        Notices entries ->
            Html.main_ []
                [ a [ href "../" ] [ text "← Play pinterm" ]
                , h1 [] [ text "Licenses" ]
                , p [] [ text "Open a notice to read it here or follow the link for plain text." ]
                , Html.div []
                    (List.map
                        (\notice ->
                            Html.details []
                                [ Html.summary [] [ text notice.title ]
                                , a [ href notice.file ] [ text "Plain text" ]
                                , Html.pre [] [ text notice.body ]
                                ]
                        )
                        entries
                    )
                , a [ href "../README.html" ] [ text "Player guide →" ]
                ]


subscriptions : Page -> Sub Msg
subscriptions page =
    case page of
        Pinball model ->
            Sub.batch
                [ device Received
                , Browser.Events.onResize Resize
                , if model.phase == Playing then
                    Browser.Events.onAnimationFrame Clock

                  else
                    Sub.none
                ]

        _ ->
            Sub.none


send : Model -> String -> List ( String, E.Value ) -> Cmd Msg
send model kind fields =
    effect (E.object (( "id", E.int model.request ) :: ( "kind", E.string kind ) :: fields))


load : String -> Model -> Cmd Msg
load history model =
    if model.phase == Loading || model.phase == Restarting then
        send model
            "load"
            [ ( "seed", E.int model.settings.seed )
            , ( "table", E.int model.settings.table )
            , ( "guide", E.bool (model.flags.mode == Guide) )
            , ( "save", E.bool (model.flags.mode == Full) )
            , ( "history", E.string history )
            ]

    else
        send model "stop" []


restart : String -> Settings -> Model -> ( Model, Cmd Msg )
restart history settings old =
    let
        fresh : Model
        fresh =
            Game.initial old.flags

        next : Model
        next =
            { fresh
                | phase =
                    if old.phase == Finished then
                        Restarting

                    else
                        Loading
                , settings = settings
                , draft = String.fromInt settings.seed
                , request = old.request + 1
                , served = old.served
            }
    in
    ( next, load history next )


update : Msg -> Page -> ( Page, Cmd Msg )
update msg page =
    case page of
        Pinball model ->
            Tuple.mapFirst Pinball (transition msg model)

        _ ->
            ( page, Cmd.none )


quiet : Model -> ( Model, Cmd Msg )
quiet model =
    ( model, Cmd.none )


failure : Failure -> Model -> ( Model, Cmd Msg )
failure problem model =
    let
        next : Model
        next =
            { model | phase = Failed problem, request = model.request + 1, sound = Silent }
    in
    ( next, send next "stop" [] )


transition : Msg -> Model -> ( Model, Cmd Msg )
transition msg model =
    case msg of
        Received value ->
            case D.decodeValue Game.replyDecoder value of
                Err err ->
                    failure (Protocol err) model

                Ok ( request, event ) ->
                    if request == model.request then
                        receive event model

                    else
                        quiet model

        BuildId response ->
            quiet { model | served = Result.withDefault "unavailable" (Result.map String.trim response) }

        Resize width height ->
            let
                flags : Game.Flags
                flags =
                    model.flags
            in
            quiet { model | flags = { flags | size = ( toFloat width, toFloat height ) } }

        Clock timestamp ->
            if model.phase == Playing then
                tick (Time.posixToMillis timestamp) model

            else
                quiet model

        Begin ->
            case model.phase of
                Waiting ->
                    toggle { model | phase = Playing }

                Finished ->
                    restart "keep"
                        (Settings
                            (if model.settings.seed == 9007199254740991 then
                                0

                             else
                                model.settings.seed + 1
                            )
                            0
                        )
                        model

                _ ->
                    quiet model

        Key down key ->
            keyPress down key model

        ClickKey key ->
            quiet (enqueue [ Down key, Up key ] model)

        Leave ->
            quiet (release model)

        Toggle ->
            toggle model

        Pause ->
            if model.phase == Playing then
                focus (release { model | phase = Paused, previous = Nothing })

            else if model.phase == Paused then
                focus { model | phase = Playing }

            else
                quiet model

        Draft raw ->
            quiet { model | draft = raw }

        Apply ->
            case Game.parseSeed model.draft of
                Nothing ->
                    quiet model

                Just seed ->
                    restart "push" (Settings seed model.settings.table) model

        Table n ->
            restart "push" (Settings model.settings.seed (modBy (List.length Game.tables) n)) model

        Reset ->
            if model.phase == Failed InvalidRoute then
                restart "replace" model.settings model

            else
                restart "keep" model.settings model


receive : Reply -> Model -> ( Model, Cmd Msg )
receive event model =
    case event of
        Fault reason ->
            failure (Engine reason) model

        Quit ->
            quiet { model | phase = Finished }

        Ready ->
            if model.phase == Restarting then
                toggle { model | phase = Playing }

            else if model.phase /= Loading then
                quiet model

            else
                let
                    prepared : Model
                    prepared =
                        enqueue (List.repeat model.settings.table (Down "]")) model
                in
                case model.flags.mode of
                    Full ->
                        focus { prepared | phase = Waiting }

                    Demo ->
                        toggle { prepared | phase = Playing }

                    Guide ->
                        focus (enqueue [ Down "Enter", Up " " ] { prepared | phase = Playing })

        Nudge ->
            if model.phase == Playing then
                quiet (enqueue [ Down "t" ] model)

            else
                quiet model

        Sound token enabled ->
            if token == model.audioId && model.sound == Enabling then
                quiet
                    { model
                        | sound =
                            if enabled then
                                Audible

                            else
                                Unavailable
                    }

            else
                quiet model

        Log line ->
            quiet { model | lastEvent = line }

        Fingers phase points ->
            if model.phase == Finished && phase == "start" then
                transition Begin model

            else if model.phase == Playing then
                quiet (gesture phase points model)

            else
                quiet model

        LostFocus ->
            let
                inactive : Model
                inactive =
                    release (touch Touch.ReleaseAll model)
            in
            if model.flags.mode == Guide && model.phase == Playing then
                quiet { inactive | phase = Paused, previous = Nothing }

            else
                quiet inactive

        History route ->
            let
                flags : Game.Flags
                flags =
                    model.flags

                fresh : Model
                fresh =
                    Game.initial { flags | route = route }

                next : Model
                next =
                    { fresh | request = model.request + 1, served = model.served }
            in
            ( next, load "keep" next )


focus : Model -> ( Model, Cmd Msg )
focus model =
    ( model, send model "focus" [] )


toggle : Model -> ( Model, Cmd Msg )
toggle model =
    let
        enable : Bool
        enable =
            model.sound /= Audible && model.sound /= Enabling

        next : Model
        next =
            { model
                | audioId = model.audioId + 1
                , sound =
                    if enable then
                        Enabling

                    else
                        Silent
            }
    in
    ( next, send next "audio" [ ( "enabled", E.bool enable ), ( "token", E.int next.audioId ) ] )


enqueue : List Action -> Model -> Model
enqueue actions model =
    { model | pending = List.take 256 (List.reverse actions ++ model.pending) }


release : Model -> Model
release model =
    enqueue (List.map Up (Set.toList model.held)) { model | held = Set.empty }


keyPress : Bool -> String -> Model -> ( Model, Cmd Msg )
keyPress down key model =
    if not down then
        quiet (enqueue [ Up key ] { model | held = Set.remove key model.held })

    else if model.flags.mode == Guide then
        case key of
            "m" ->
                transition Toggle model

            "p" ->
                transition Pause model

            "n" ->
                transition Reset model

            "[" ->
                transition (Table (model.settings.table - 1)) model

            "]" ->
                transition (Table (model.settings.table + 1)) model

            _ ->
                if model.phase == Playing && not (Set.member key model.held) then
                    quiet (enqueue [ Down key ] { model | held = Set.insert key model.held })

                else
                    quiet model

    else if model.phase == Playing then
        quiet (enqueue [ Down key ] { model | held = Set.insert key model.held })

    else
        quiet model


touch : Touch.Event -> Model -> Model
touch event model =
    let
        ( state, actions ) =
            Touch.step model.flags.size model.elapsed event model.touch
    in
    enqueue actions { model | touch = state }


gesture : String -> List Touch.Point -> Model -> Model
gesture phase points model =
    let
        counts : { start : Int, move : Int, end : Int, cancel : Int }
        counts =
            model.counts

        ( next, action ) =
            case phase of
                "start" ->
                    ( { counts | start = counts.start + 1 }, Touch.Start )

                "move" ->
                    ( { counts | move = counts.move + 1 }, Touch.Move )

                "end" ->
                    ( { counts | end = counts.end + 1 }, \pt -> Touch.End pt.id )

                _ ->
                    ( { counts | cancel = counts.cancel + 1 }, \pt -> Touch.End pt.id )
    in
    List.foldl (\point -> touch (action point)) { model | counts = next } points


tick : Int -> Model -> ( Model, Cmd Msg )
tick now model =
    let
        frame : Int
        frame =
            model.frame + 1

        elapsed : Float
        elapsed =
            if model.flags.mode == Demo then
                toFloat frame * 1000 / 60

            else
                model.elapsed + toFloat (clamp 0 100 (now - Maybe.withDefault now model.previous))

        timed : Model
        timed =
            touch Touch.Tick { model | frame = frame, elapsed = elapsed, previous = Just now }

        actions : List Action
        actions =
            List.reverse timed.pending
                ++ (if model.flags.mode == Demo then
                        Game.demoInput frame

                    else
                        []
                   )
    in
    ( { timed | pending = [] }
    , send model
        "frame"
        [ ( "time", E.float elapsed ), ( "keys", E.list (Touch.label >> E.string) actions ), ( "audible", E.bool (model.sound == Audible) ) ]
    )
