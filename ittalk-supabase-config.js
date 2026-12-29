/**
 * 잇톡 (itTalk) + 잇톡 관리자 공용 Supabase 연동 모듈
 * 실제 배포 시 SUPABASE_URL, SUPABASE_ANON_KEY 두 줄만 채워 넣고 사용하세요.
 */
export const ITTALK_SUPABASE_CONFIG = {
  SUPABASE_URL: 'https://YOUR_PROJECT_REF.supabase.co',
  SUPABASE_ANON_KEY: 'YOUR_SUPABASE_ANON_KEY'
};

// 브라우저(CDN) 기준: <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
export function createItTalkClient(supabaseLib) {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = ITTALK_SUPABASE_CONFIG;
  const sb = supabaseLib.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  return {
    sb,

    // ===== 공통 =====
    async getSettings() {
      const { data, error } = await sb.from('app_settings').select('*').eq('id', 1).single();
      if (error) throw error;
      return data;
    },
    async getNotices(limit = 5) {
      const { data, error } = await sb.from('notices').select('*').order('created_at', { ascending: false }).limit(limit);
      if (error) throw error;
      return data;
    },

    // ===== 잇톡 사용자 앱 =====
    async listTalks(limit = 50) {
      const { data, error } = await sb
        .from('talks')
        .select('id, content, photo_url, is_hidden, created_at, users(id, nickname, gender, age_group, is_fast_reply)')
        .eq('is_hidden', false)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data;
    },
    async createTalk(content, photoUrl = null) {
      const { data, error } = await sb.rpc('create_talk_with_reward', {
        p_content: content,
        p_photo_url: photoUrl
      });
      if (error) throw error;
      return data; // { talk_id, rewarded, dotori }
    },
    async sendNote(receiverId, content) {
      const { data, error } = await sb.rpc('send_note_with_dotori', {
        p_receiver_id: receiverId,
        p_content: content
      });
      if (error) throw error;
      return data;
    },
    async reportTalk({ targetUserId, talkId, reason }) {
      const { data: { user } } = await sb.auth.getUser();
      const { error } = await sb.from('reports').insert({
        reporter_id: user.id,
        target_user_id: targetUserId,
        talk_id: talkId,
        reason
      });
      if (error) throw error;
    },

    // ===== 잇톡 관리자 콘솔 =====
    async adminIsOwner() {
      const { data, error } = await sb.rpc('is_admin');
      if (error) return false;
      return Boolean(data);
    },
    async adminAdjustJelly(targetUserId, delta, reason) {
      const { data, error } = await sb.rpc('admin_adjust_dotori', {
        p_target_user: targetUserId,
        p_delta: delta,
        p_reason: reason
      });
      if (error) throw error;
      return data;
    },
    async adminResolveReport(reportId, kind) {
      const { error } = await sb.rpc('admin_resolve_report', {
        p_report_id: reportId,
        p_kind: kind // 'hide' | 'warn' | 'suspend' | 'ban' | 'dismiss'
      });
      if (error) throw error;
    },
    async adminUpdateSettings(patch) {
      const { error } = await sb.from('app_settings').update(patch).eq('id', 1);
      if (error) throw error;
    },
    async adminAddBanword(word) {
      const { error } = await sb.from('banwords').insert({ word });
      if (error) throw error;
    },
    async adminPublishNotice({ title, body, target = '전체 회원' }) {
      const { error } = await sb.from('notices').insert({ title, body, target });
      if (error) throw error;
    },

    // ===== 실시간 구독 (쪽지/토크/공지 즉시 반영) =====
    subscribeLive({ onTalk, onNotice }) {
      const ch = sb.channel('ittalk-live');
      if (onTalk) {
        ch.on('postgres_changes', { event: '*', schema: 'public', table: 'talks' }, onTalk);
      }
      if (onNotice) {
        ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notices' }, onNotice);
      }
      return ch.subscribe();
    }
  };
}
