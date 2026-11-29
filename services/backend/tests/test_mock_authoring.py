"""Mock authoring security and publication preflight checks."""
import asyncio, pathlib, sys, unittest, uuid
from unittest.mock import patch
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from tests.test_mock_hybrid_system import _ensure_lightweight_fastapi_stub
_ensure_lightweight_fastapi_stub()
from app import mock_system_port as mock
from app import mock_authoring_port as author
class Req:
 def __init__(self,body): self.body=body
 async def json(self): return self.body
class Tests(unittest.TestCase):
 def post(self,data,role='teacher'):
  async def auth(_): return {'id':uuid.uuid4(),'role':role}
  with patch.object(mock,'_auth_user',auth):return asyncio.run(author.save_mock_draft(Req(data)))
 def test_published_version(self):
  row={'publication_state':'published','module':'mock','content_type':'task1','track':'academic','content_snapshot':{'prompt':'Real prompt'}}
  self.assertTrue(author._eligible_version(row,'writing','task1','academic'))
  self.assertFalse(author._eligible_version({**row,'publication_state':'draft'},'writing','task1','academic'))
  self.assertFalse(author._eligible_version({**row,'module':'writing'},'writing','task1','academic'))
  self.assertFalse(author._eligible_version(row,'writing','task2','academic'))
  self.assertFalse(author._eligible_version(row,'writing','task1','general'))
  self.assertTrue(author._eligible_version({**row,'track':'unspecified'},'writing','task1','general'))
 def test_imported_json_validation(self):
  q=[{'id':str(i),'questionText':'Real item','correctAnswer':'A'} for i in range(40)]
  self.assertEqual(author._validate_material_payload('listening',{'questions':q},True),(None,None))
  self.assertEqual(author._validate_material_payload('reading',{'questions':q,'passages':[{'bodyText':'Real passage'}]},False),(None,None))
  self.assertEqual(author._validate_material_payload('writingTask2',{'prompt':'Actual essay prompt'},False),(None,None))
  self.assertEqual(author._validate_material_payload('listening',{'questions':q},False)[0],'missing_audio')
  self.assertEqual(author._validate_material_payload('writingTask1',{'prompt':'Graph prompt'},False)[0],'missing_task1_visual')
  self.assertEqual(author._validate_material_payload('reading',{'questions':q[:39],'passages':[{'bodyText':'Passage'}]},False)[0],'invalid_question_count')
  self.assertEqual(author._validate_material_payload('reading',{'questions':q,'passages':[]},False)[0],'missing_passages')
 def test_existing_reading_snapshot_preserves_layout_and_grading(self):
  from app import mock_existing_sources as existing
  from app.mock_scoring_engine import grade_mock_section,sanitize_section_payload_for_exam

  passages=[uuid.uuid4() for _ in range(3)]
  group_id=uuid.uuid4()
  slots=[{'passage_id':pid,'passage_no':i+1} for i,pid in enumerate(passages)]
  questions=[]
  for index in range(40):
   pid=passages[min(index//14,2)]
   questions.append({'id':uuid.uuid4(),'passage_id':pid,'question_text':f'Question {index+1}',
     'type':'short_answer','type_code':'SAQ','options':None,'correct_answer':'40 millimetres',
     'explanation':'published evidence','accepted_answers':['40 mm'],'answer_constraint':{'max_words':2},
     'group_id':None,'question_no':index+1})
  for i, letter in enumerate(('C','E')):
   questions[i].update(type='multiple_choice',type_code='MCQ',
     options=[f'{x}) Option {x}' for x in 'ABCDE'],correct_answer=letter,accepted_answers=[],
     answer_constraint={'source_multi_group':'source-1'},group_id=group_id)

  class Database:
   async def fetchrow(self,sql,*args):
    return {'title':'Published Reading'}
   async def fetch(self,sql,*args):
    if 'FROM reading_passages' in sql:
     return [{'id':pid,'title':'Article','body_text':'Passage text'} for pid in passages]
    if 'FROM reading_question_groups' in sql:
     return [{'id':group_id,'passage_id':passages[0],'display_title':'Questions 1–2',
              'instructions_text':'Choose TWO letters.','shared_choices':[]}]
    if 'FROM reading_questions' in sql:return questions
    raise AssertionError(sql)

  async def eligible(*args):return slots,questions
  with patch.object(existing,'eligible',eligible):
   material=asyncio.run(existing.source_snapshot(Database(),'reading',uuid.uuid4()))
  self.assertEqual(material['layout'],'ielts-native-v1')
  self.assertEqual([q['order'] for q in material['questions']],list(range(1,41)))
  pair=material['groups'][0]
  self.assertEqual((pair['instructions'],pair['selectionCount']),('Choose TWO letters.',2))
  self.assertEqual(len(pair['options']),5)
  self.assertEqual(len(pair['questionIds']),2)
  answers={str(q['id']):'40 mm' for q in questions}
  answers.update({str(questions[0]['id']):'E',str(questions[1]['id']):'C'})
  result=grade_mock_section('reading',material['questions'],answers,
                            groups_by_id={g['id']:g for g in material['groups']})
  self.assertEqual(result['rawScore'],40)
  safe=sanitize_section_payload_for_exam(material)
  self.assertNotIn('correct_answer',safe['questions'][0])
  self.assertNotIn('accepted_answers',safe['questions'][2])
 def test_only_mock_module_allowed(self):
  row={'publication_state':'published','module':'mock','content_type':'listening','track':'academic','content_snapshot':{'questions':[]}}
  self.assertTrue(author._eligible_version(row,'listening',None,'academic'))
  self.assertFalse(author._eligible_version({**row,'module':'listening'},'listening',None,'academic'))
 def test_invalid_title(self):
  r=self.post({'title':'','track':'academic','sections':{}})
  self.assertEqual(r.status_code,422)
 def test_no_materials_publish(self):
  r=self.post({'title':'Weekly Mock','track':'academic','sections':{},'publish':True})
  self.assertEqual(r.status_code,422)
  self.assertIn(b'missing_sections',r.body)
 def test_student_rejected(self):
  self.assertEqual(self.post({'title':'Mock','track':'academic','sections':{}},'student').status_code,403)
 def test_invalid_binding_uuid(self):
  self.assertEqual(self.post({'title':'Weekly Mock','track':'academic','sections':{'reading':'nonsense'}}).status_code,422)
if __name__=='__main__':unittest.main()
