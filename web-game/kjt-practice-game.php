<?php
// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * KJT Practice World — the play-money investing game for the website's Good Fun section.
 * Meant to live inside the KJT Site Core plugin (no new plugin): copy the folder "kjt-practice-game"
 * into the plugin and add one line to the plugin's main file:
 *     require_once __DIR__ . '/kjt-practice-game/kjt-practice-game.php';
 * Then put the shortcode [kjt_practice_game] on the Good Fun page (or its own page).
 *
 * It adds:
 *  - the shortcode, which loads kjt-game.js and kjt-game.css only on the page that shows the game;
 *  - a small price relay at /wp-json/kjt/v1/game-price, so visitors' browsers never contact other sites:
 *    the server asks Yahoo Finance for prices (charts and symbol search) and keeps each answer for a while,
 *    so even many visitors cause few requests. It only relays these two kinds of request, with checked inputs.
 * Nothing about visitors is stored on the server: each visitor's game is kept in their own browser only.
 */
if (!defined('ABSPATH')) exit;

define('KJT_GAME_VERSION', '1.57');

add_shortcode('kjt_practice_game', function () {
	$base = plugin_dir_url(__FILE__);
	wp_enqueue_style('kjt-practice-game', $base . 'kjt-game.css', [], KJT_GAME_VERSION);
	wp_enqueue_script('kjt-practice-game', $base . 'kjt-game.js', [], KJT_GAME_VERSION, true);
	return '<div id="kjt-practice-game" data-api="' . esc_url(rest_url('kjt/v1/game-price')) . '" data-img="' . esc_url($base . 'img/') . '"></div>';
});

add_action('rest_api_init', function () {
	register_rest_route('kjt/v1', '/game-price', [
		'methods' => 'GET',
		'permission_callback' => '__return_true',
		'callback' => 'kjt_game_price',
	]);
});

function kjt_game_price(WP_REST_Request $r) {
	$type = $r->get_param('type');
	if ($type === 'search') {
		$q = mb_substr(trim(sanitize_text_field((string) $r->get_param('q'))), 0, 40);
		if ($q === '') return new WP_Error('kjt_game', 'empty', ['status' => 400]);
		$url = 'https://query1.finance.yahoo.com/v1/finance/search?quotesCount=8&newsCount=0&q=' . rawurlencode($q);
		$keep = DAY_IN_SECONDS;
	} elseif ($type === 'chart') {
		$sym = strtoupper(preg_replace('/[^A-Za-z0-9.=\-^]/', '', (string) $r->get_param('symbol')));
		if ($sym === '' || strlen($sym) > 20) return new WP_Error('kjt_game', 'bad symbol', ['status' => 400]);
		$range = in_array($r->get_param('range'), ['1mo', '1y', '5y', 'max'], true) ? $r->get_param('range') : '1y';
		$int = in_array($r->get_param('interval'), ['1d', '1wk', '1mo'], true) ? $r->get_param('interval') : '1d';
		$url = 'https://query1.finance.yahoo.com/v8/finance/chart/' . rawurlencode($sym) . '?range=' . $range . '&interval=' . $int;
		$keep = $int === '1d' ? 15 * MINUTE_IN_SECONDS : ($int === '1wk' ? 6 * HOUR_IN_SECONDS : DAY_IN_SECONDS);
	} else {
		return new WP_Error('kjt_game', 'unknown request', ['status' => 400]);
	}
	$key = 'kjt_game_' . md5($url);
	$hit = get_transient($key);
	if ($hit !== false) return new WP_REST_Response(json_decode($hit, true), 200);
	$res = wp_remote_get($url, ['timeout' => 12, 'user-agent' => 'Mozilla/5.0 (compatible; KJT-Practice-World)']);
	if (is_wp_error($res) || wp_remote_retrieve_response_code($res) !== 200) {
		$old = get_option($key . '_last');   /* the last good answer, if the source is busy */
		if ($old) return new WP_REST_Response(json_decode($old, true), 200);
		return new WP_Error('kjt_game', 'prices unavailable', ['status' => 502]);
	}
	$body = wp_remote_retrieve_body($res);
	if (json_decode($body) === null) return new WP_Error('kjt_game', 'bad answer', ['status' => 502]);
	set_transient($key, $body, $keep);
	if ($type === 'chart') update_option($key . '_last', $body, false);
	return new WP_REST_Response(json_decode($body, true), 200);
}
