module Cabinet exposing (view)

import Game exposing (Audio(..), Failure(..), Mode(..), Model, Msg(..), Phase(..))
import Html exposing (Html, a, button, div, form, img, input, label, option, p, pre, select, span, text)
import Html.Attributes exposing (alt, attribute, class, disabled, for, hidden, href, id, maxlength, selected, src, tabindex, type_, value)
import Html.Events exposing (on, onBlur, onClick, onInput, onSubmit, preventDefaultOn)
import Json.Decode as D


view : Model -> Html Msg
view model =
    if model.flags.mode == Guide then
        guide model

    else
        full model


terminal : Html Msg
terminal =
    Html.node "pin-terminal" [ id "terminal", attribute "inert" "", attribute "aria-hidden" "true" ] []


fallback : Model -> Html Msg
fallback model =
    div [ id "fallback", hidden (not (unavailable model.phase)) ]
        [ img [ src "./terminal.png", alt model.flags.alt ] []
        , div [ id "status", attribute "role" "status" ]
            (case model.phase of
                Failed problem ->
                    [ p [] [ text "Live game unavailable. ", text (explain problem) ]
                    , button [ onClick Reset ]
                        [ text
                            (if problem == InvalidRoute then
                                "Use default settings"

                             else
                                "Try again"
                            )
                        ]
                    ]

                _ ->
                    [ text "Loading the table…" ]
            )
        , a [ href "./README.html#native" ] [ text "Play in a terminal" ]
        ]


unavailable : Phase -> Bool
unavailable phase =
    case phase of
        Loading ->
            True

        Restarting ->
            True

        Failed _ ->
            True

        _ ->
            False


explain : Failure -> String
explain problem =
    case problem of
        InvalidRoute ->
            "Use a table from 0 to 4 and a whole number for the seed."

        Engine message ->
            message

        Protocol err ->
            D.errorToString err


guide : Model -> Html Msg
guide model =
    let
        paused : Bool
        paused =
            model.phase == Paused

        query : String
        query =
            "?seed=" ++ String.fromInt model.settings.seed ++ "&table=" ++ String.fromInt model.settings.table
    in
    div []
        [ fallback model
        , div [ id "screen", hidden (unavailable model.phase) ]
            [ div [ class "strip" ]
                [ select [ id "table", attribute "aria-label" "Start a new game on this table", onInput (\n -> Table (Maybe.withDefault 0 (String.toInt n))) ]
                    (List.indexedMap (\i name -> option [ value (String.fromInt i), selected (i == model.settings.table) ] [ text name ]) Game.tables)
                , button [ id "sound", attribute "data-audio" "click", onClick Toggle, pressed (model.sound == Audible) ] [ text (soundLabel model.sound) ]
                , button [ id "pause", onClick Pause, pressed paused ]
                    [ text
                        (if paused then
                            "Resume"

                         else
                            "Pause"
                        )
                    ]
                , button [ id "reset", onClick Reset ] [ text "Reset" ]
                ]
            , div ([ id "board", tabindex 0, attribute "data-audio" "m", attribute "role" "application", attribute "aria-label" "Pinball. Hold Space to launch, Z and slash to flip, P to pause, M for sound.", onBlur Leave ] ++ keyboard model)
                [ terminal ]
            , div [ class "controls" ]
                [ paddle paused "left" "z" "◀ Left"
                , paddle paused "launch" " " "Launch"
                , paddle paused "right" "/" "Right ▶"
                ]
            , div [ class "note" ]
                [ span [] [ text "Hold to pull · Release to fire" ], a [ href ("./" ++ query) ] [ text "Full screen ↗" ] ]
            , Html.details [ class "seed" ]
                [ Html.summary [] [ text ("Game seed · " ++ String.fromInt model.settings.seed) ]
                , form [ onSubmit Apply ]
                    [ label [ for "seed" ] [ text "Repeat a game with the same number and moves." ]
                    , input [ id "seed", attribute "inputmode" "numeric", value model.draft, onInput Draft, maxlength 20, attribute "aria-label" "Game seed" ] []
                    , button [ type_ "submit", disabled (Game.parseSeed model.draft == Nothing) ] [ text "Play seed" ]
                    , p [ attribute "role" "status" ]
                        [ text
                            (if Game.parseSeed model.draft == Nothing then
                                "Enter a whole number from 0 to 9007199254740991."

                             else
                                ""
                            )
                        ]
                    ]
                ]
            ]
        ]


soundLabel : Audio -> String
soundLabel audio =
    case audio of
        Silent ->
            "Sound off"

        Enabling ->
            "Starting…"

        Audible ->
            "Sound on"

        Unavailable ->
            "No audio"


pressed : Bool -> Html.Attribute msg
pressed yes =
    attribute "aria-pressed"
        (if yes then
            "true"

         else
            "false"
        )


paddle : Bool -> String -> String -> String -> Html Msg
paddle paused name key caption =
    button
        [ id name
        , disabled paused
        , attribute "data-key" key
        , preventDefaultOn "pointerdown"
            (D.field "button" D.int
                |> D.andThen
                    (\n ->
                        if n == 0 then
                            D.succeed ( Key True key, True )

                        else
                            D.fail "Secondary pointer"
                    )
            )
        , on "lostpointercapture" (D.succeed (Key False key))
        , on "click"
            (D.field "detail" D.int
                |> D.andThen
                    (\n ->
                        if n == 0 then
                            D.succeed (ClickKey key)

                        else
                            D.fail "Handled on press"
                    )
            )
        ]
        [ text caption ]


keyboard : Model -> List (Html.Attribute Msg)
keyboard model =
    let
        listen : String -> Bool -> Html.Attribute Msg
        listen name down =
            preventDefaultOn name
                (D.map5
                    (\key ctrl altKey meta repeat ->
                        { key =
                            if String.length key == 1 then
                                String.toLower key

                            else
                                key
                        , ctrl = ctrl
                        , alt = altKey
                        , meta = meta
                        , repeat = repeat
                        }
                    )
                    (D.field "key" D.string)
                    (D.field "ctrlKey" D.bool)
                    (D.field "altKey" D.bool)
                    (D.field "metaKey" D.bool)
                    (D.field "repeat" D.bool)
                    |> D.andThen
                        (\e ->
                            if e.meta || e.alt || e.key == "Tab" then
                                D.fail "Browser shortcut"

                            else if e.ctrl then
                                if e.key == "c" && model.flags.mode /= Guide then
                                    D.succeed ( Key down "Ctrl-C", True )

                                else
                                    D.fail "Browser shortcut"

                            else if down && (model.phase == Waiting || model.phase == Finished) then
                                D.succeed ( Begin, True )

                            else if (model.flags.mode == Guide && e.repeat) || not (List.member e.key (gameKeys model.flags.mode)) then
                                D.fail "Outside the playfield"

                            else
                                D.succeed ( Key down e.key, True )
                        )
                )
    in
    [ listen "keydown" True, listen "keyup" False ]


gameKeys : Mode -> List String
gameKeys mode =
    [ "z", "/", " ", "t", "p", "m", "h", "?", "n", "Enter", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "[", "]" ]
        ++ (if mode == Guide then
                []

            else
                [ "q", "Escape" ]
           )


full : Model -> Html Msg
full model =
    div []
        [ div
            ([ id "board"
             , tabindex 0
             , attribute "data-audio"
                (if model.phase == Waiting then
                    "*"

                 else
                    ""
                )
             , attribute "aria-label" "Pinball"
             , attribute "role" "application"
             , class
                (if model.phase == Playing then
                    "playing"

                 else
                    ""
                )
             ]
                ++ keyboard model
            )
            [ terminal
            , div [ id "touch" ] []
            , div [ class "hint left" ] [ text "◀ left flipper" ]
            , div [ class "hint right" ] [ text "right flipper ▶" ]
            , div [ class "hint stroke" ] [ text "↓ swipe down to launch" ]
            , button [ id "start", attribute "data-audio" "*", hidden (model.phase /= Waiting && model.phase /= Finished), onClick Begin ]
                [ span [ class "title" ] [ text "PINTERM" ]
                , span [ class "go" ]
                    [ text
                        (if model.phase == Finished then
                            "Thanks for playing. Press any key to play again."

                         else
                            "Tap, click or press any key to play with sound"
                        )
                    ]
                , span [ class "keys" ] [ text "Z / ← and / / → flip · Space launches · T nudges · P pauses · M mutes · H shows help" ]
                , span [ class "keys" ] [ text "Hold the lower corners to flip. Swipe down to launch. A longer swipe launches harder." ]
                ]
            ]
        , fallback model
        , if model.flags.diagnostic then
            diagnostics model

          else
            text ""
        , Html.footer []
            [ text "Roc in WebAssembly · "
            , a [ href "https://github.com/coder/ghostty-web" ] [ text "ghostty-web" ]
            , text " · "
            , a [ href "./README.html" ] [ text "guide" ]
            , text " · "
            , a [ href "https://github.com/pmarreck/pinterm" ] [ text "source" ]
            , text " · "
            , a [ href "./licenses/" ] [ text "licenses" ]
            ]
        ]


diagnostics : Model -> Html Msg
diagnostics model =
    let
        count : String -> Int -> String
        count name n =
            name ++ String.fromInt n

        counts : { start : Int, move : Int, end : Int, cancel : Int }
        counts =
            model.counts
    in
    pre [ id "diag" ]
        [ text
            (String.join "\n"
                [ "build "
                    ++ model.flags.build
                    ++ " served "
                    ++ model.served
                    ++ (if model.served == model.flags.build then
                            " ok"

                        else if model.served == "pending" then
                            " ?"

                        else
                            " STALE"
                       )
                , "touch" ++ count " ts " counts.start ++ count " tm " counts.move ++ count " te " counts.end ++ count " tc " counts.cancel
                , "gesture " ++ model.touch.last
                , "event " ++ model.lastEvent
                , "view " ++ String.fromFloat (Tuple.first model.flags.size) ++ "x" ++ String.fromFloat (Tuple.second model.flags.size)
                ]
            )
        ]
